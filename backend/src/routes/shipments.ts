import { Router, Response } from 'express';
import { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { pool, withTransaction } from '../config/db';
import { AuthenticatedRequest, requireRole } from '../middleware/auth';
import {
  earnPointsAndUpdateTierInTx,
  generateBusinessCode,
  HttpError,
} from '../utils/pricing';
import { writeAuditLog } from '../utils/settings';

const router = Router();

router.get('/track', async (req, res: Response) => {
  try {
    const code = ((req.query.code as string) || '').trim().toUpperCase();
    const phone = ((req.query.phone as string) || '').trim();
    if (!code && !phone) {
      res.status(400).json({ error: 'Vui lòng nhập mã đơn hàng, mã thuê, mã vận đơn hoặc SĐT.' });
      return;
    }

    const [orders] = await pool.query<RowDataPacket[]>(
      `SELECT o.*, cu.full_name AS customer_name, cu.phone AS customer_phone
       FROM orders o
       LEFT JOIN users cu ON cu.id = o.customer_id
       WHERE (? != '' AND o.order_code = ?)
          OR (? != '' AND cu.phone = ?)
       ORDER BY o.created_at DESC
       LIMIT 10`,
      [code, code, phone, phone]
    );

    const [rentals] = await pool.query<RowDataPacket[]>(
      `SELECT r.*
       FROM rentals r
       WHERE (? != '' AND r.rental_code = ?)
          OR (? != '' AND r.customer_phone = ?)
       ORDER BY r.created_at DESC
       LIMIT 10`,
      [code, code, phone, phone]
    );

    const [shipments] = await pool.query<RowDataPacket[]>(
      `SELECT s.*, u.full_name AS shipper_name, u.phone AS shipper_phone
       FROM shipments s
       LEFT JOIN users u ON u.id = s.shipper_id
       WHERE (? != '' AND s.tracking_code = ?)
          OR (? != '' AND s.recipient_phone = ?)
       ORDER BY s.updated_at DESC
       LIMIT 10`,
      [code, code, phone, phone]
    );

    // Also resolve shipment if code matched an order or rental
    const extraShipments: RowDataPacket[] = [];
    for (const o of orders) {
      const [sRows] = await pool.query<RowDataPacket[]>(
        `SELECT s.*, u.full_name AS shipper_name, u.phone AS shipper_phone
         FROM shipments s LEFT JOIN users u ON u.id = s.shipper_id
         WHERE s.reference_type = 'ORDER' AND s.reference_id = ?`,
        [o.id]
      );
      if (sRows[0]) o.shipment = sRows[0];
    }
    for (const r of rentals) {
      const [sRows] = await pool.query<RowDataPacket[]>(
        `SELECT s.*, u.full_name AS shipper_name, u.phone AS shipper_phone
         FROM shipments s LEFT JOIN users u ON u.id = s.shipper_id
         WHERE s.reference_type IN ('RENTAL_DELIVERY', 'RENTAL_PICKUP') AND s.reference_id = ?`,
        [r.id]
      );
      if (sRows[0]) r.shipment = sRows[0];
    }

    res.json({ orders, rentals, shipments: [...shipments, ...extraShipments] });
  } catch (err) {
    console.error('[SHIPMENTS/TRACK]', err);
    res.status(500).json({ error: 'Không thể tra cứu hành trình đơn hàng.' });
  }
});

router.get(
  '/',
  requireRole([
    'ADMIN',
    'SHOP_MANAGER',
    'WAREHOUSE_STAFF',
    'INVENTORY_MANAGER',
    'SHIPPER',
    'ACCOUNTANT',
  ]),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const isShipper = req.user!.role === 'SHIPPER';
      const { status, reference_type } = req.query as {
        status?: string;
        reference_type?: string;
      };

      const conditions: string[] = [];
      const params: unknown[] = [];

      if (isShipper) {
        conditions.push('(s.shipper_id = ? OR s.shipper_id IS NULL)');
        params.push(req.user!.userId);
      }

      if (status && status !== 'ALL') {
        if (status === 'ACTIVE_QUEUE') {
          conditions.push(`s.status IN ('WAITING_PICKUP', 'PICKED_UP', 'DELIVERING')`);
        } else {
          conditions.push('s.status = ?');
          params.push(status);
        }
      }

      if (reference_type && reference_type !== 'ALL') {
        conditions.push('s.reference_type = ?');
        params.push(reference_type);
      }

      const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT s.*, u.full_name AS shipper_name, u.phone AS shipper_phone,
                CASE
                  WHEN s.reference_type = 'ORDER' THEN (SELECT order_code FROM orders WHERE id = s.reference_id)
                  ELSE (SELECT rental_code FROM rentals WHERE id = s.reference_id)
                END AS reference_code
         FROM shipments s
         LEFT JOIN users u ON u.id = s.shipper_id
         ${where}
         ORDER BY FIELD(s.status, 'WAITING_PICKUP', 'PICKED_UP', 'DELIVERING', 'DELIVERED', 'FAILED'), s.updated_at DESC, s.id DESC
         LIMIT 100`,
        params
      );
      res.json({ shipments: rows });
    } catch (err) {
      console.error('[SHIPMENTS/LIST]', err);
      res.status(500).json({ error: 'Không thể tải danh sách vận đơn.' });
    }
  }
);

router.post(
  '/',
  requireRole([
    'ADMIN',
    'SHOP_MANAGER',
    'WAREHOUSE_STAFF',
    'INVENTORY_MANAGER',
    'SALES_STAFF',
  ]),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { reference_type, reference_id, shipper_id } = req.body as {
        reference_type?: 'ORDER' | 'RENTAL_DELIVERY' | 'RENTAL_PICKUP';
        reference_id?: number;
        shipper_id?: number | null;
      };

      if (!reference_type || !reference_id) {
        res.status(400).json({ error: 'Thiếu reference_type hoặc reference_id.' });
        return;
      }

      const trackingCode = generateBusinessCode('LV-TRK');

      const created = await withTransaction(async (conn) => {
        let recipientName = '';
        let recipientPhone = '';
        let address = '';
        let codAmount = 0;

        if (reference_type === 'ORDER') {
          const [oRows] = await conn.query<RowDataPacket[]>(
            `SELECT o.*, u.full_name, u.phone
             FROM orders o
             LEFT JOIN users u ON u.id = o.customer_id
             WHERE o.id = ? FOR UPDATE`,
            [Number(reference_id)]
          );
          if (oRows.length === 0) throw new HttpError(404, 'Không tìm thấy đơn hàng.');
          const ord = oRows[0];
          recipientName = ord.full_name || 'Khách Lạc Việt';
          recipientPhone = ord.phone || '0900000000';
          address = ord.shipping_address || 'Giao tận nơi';
          codAmount =
            ord.payment_method === 'COD' && ord.payment_status === 'UNPAID'
              ? Number(ord.total_amount)
              : 0;
          await conn.query(`UPDATE orders SET order_status = 'SHIPPING' WHERE id = ?`, [
            ord.id,
          ]);
        } else {
          const [rRows] = await conn.query<RowDataPacket[]>(
            `SELECT * FROM rentals WHERE id = ? FOR UPDATE`,
            [Number(reference_id)]
          );
          if (rRows.length === 0) throw new HttpError(404, 'Không tìm thấy hợp đồng thuê.');
          const rnt = rRows[0];
          recipientName = rnt.customer_name;
          recipientPhone = rnt.customer_phone;
          address = rnt.shipping_address || 'Địa chỉ khách thuê';
          codAmount =
            reference_type === 'RENTAL_DELIVERY'
              ? Number(rnt.total_rental_fee) + Number(rnt.total_deposit)
              : Number(rnt.penalty_fee || 0);
          if (reference_type === 'RENTAL_DELIVERY') {
            await conn.query(`UPDATE rentals SET status = 'SHIPPING' WHERE id = ?`, [rnt.id]);
          }
        }

        let resolvedShipperId = shipper_id ?? null;
        if (!resolvedShipperId) {
          const [sRows] = await conn.query<RowDataPacket[]>(
            `SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE r.code = 'SHIPPER' AND u.is_active = TRUE LIMIT 1`
          );
          if (sRows.length > 0) resolvedShipperId = Number(sRows[0].id);
        }

        const [ins] = await conn.query<ResultSetHeader>(
          `INSERT INTO shipments
            (tracking_code, reference_type, reference_id, shipper_id, recipient_name, recipient_phone, address, cod_amount, is_cod_collected, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, FALSE, 'WAITING_PICKUP')`,
          [
            trackingCode,
            reference_type,
            Number(reference_id),
            resolvedShipperId,
            recipientName,
            recipientPhone,
            address,
            codAmount,
          ]
        );

        return { id: ins.insertId, tracking_code: trackingCode, cod_amount: codAmount };
      });

      res.status(201).json({
        ...created,
        message: `Đã tạo vận đơn ${created.tracking_code} chuyển sang bộ phận Shipper.`,
      });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error('[SHIPMENTS/CREATE]', err);
      res.status(500).json({ error: 'Không thể tạo vận đơn.' });
    }
  }
);

router.patch(
  '/:id/status',
  requireRole(['ADMIN', 'SHOP_MANAGER', 'WAREHOUSE_STAFF', 'SHIPPER']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const shipmentId = Number(req.params.id);
      const { status, is_cod_collected, failure_reason, note } = req.body as {
        status?: 'WAITING_PICKUP' | 'PICKED_UP' | 'DELIVERING' | 'DELIVERED' | 'FAILED';
        is_cod_collected?: boolean;
        failure_reason?: string;
        note?: string;
      };
      const cleanReason = (failure_reason || note || '').trim();

      const outcome = await withTransaction(async (conn) => {
        const [rows] = await conn.query<RowDataPacket[]>(
          `SELECT * FROM shipments WHERE id = ? FOR UPDATE`,
          [shipmentId]
        );
        if (rows.length === 0) {
          throw new HttpError(404, 'Không tìm thấy vận đơn.');
        }

        const s = rows[0];
        const nextStatus = status ?? s.status;
        const nextCodCollected =
          typeof is_cod_collected === 'boolean'
            ? is_cod_collected
            : nextStatus === 'DELIVERED' && Number(s.cod_amount) > 0
            ? true
            : Boolean(s.is_cod_collected);

        const shipperId =
          s.shipper_id ?? (req.user!.role === 'SHIPPER' ? req.user!.userId : null);

        await conn.query(
          `UPDATE shipments SET status = ?, is_cod_collected = ?, shipper_id = ? WHERE id = ?`,
          [nextStatus, nextCodCollected, shipperId, shipmentId]
        );

        let earnedPoints = 0;

        if (nextStatus === 'PICKED_UP' || nextStatus === 'DELIVERING') {
          if (s.reference_type === 'ORDER') {
            await conn.query(
              `UPDATE orders SET order_status = 'SHIPPING' WHERE id = ? AND order_status IN ('PENDING', 'PACKING')`,
              [s.reference_id]
            );
          } else if (s.reference_type === 'RENTAL_DELIVERY') {
            await conn.query(
              `UPDATE rentals SET status = 'SHIPPING' WHERE id = ? AND status = 'BOOKED'`,
              [s.reference_id]
            );
          }
        }

        if (nextStatus === 'DELIVERED') {
          if (s.reference_type === 'ORDER') {
            const [oRows] = await conn.query<RowDataPacket[]>(
              `SELECT * FROM orders WHERE id = ? FOR UPDATE`,
              [s.reference_id]
            );
            if (oRows.length > 0) {
              const ord = oRows[0];
              const payDone =
                nextCodCollected ||
                Number(s.cod_amount) === 0 ||
                ord.payment_status === 'PAID';
              await conn.query(
                `UPDATE orders
                 SET order_status = 'COMPLETED',
                     payment_status = ?
                 WHERE id = ?`,
                [payDone ? 'PAID' : ord.payment_status, ord.id]
              );
              if (ord.payment_status !== 'PAID' && payDone && ord.customer_id) {
                const earnRes = await earnPointsAndUpdateTierInTx(conn, {
                  userId: Number(ord.customer_id),
                  spentAmount: Number(ord.total_amount),
                  orderId: ord.id,
                  description: `Tích điểm giao thành công đơn ${ord.order_code}`,
                });
                earnedPoints = earnRes.earnedPoints;
              }
            }
          } else if (s.reference_type === 'RENTAL_DELIVERY') {
            const [rRows] = await conn.query<RowDataPacket[]>(
              `SELECT * FROM rentals WHERE id = ? FOR UPDATE`,
              [s.reference_id]
            );
            if (rRows.length > 0) {
              const rnt = rRows[0];
              await conn.query(
                `UPDATE rentals SET status = 'ACTIVE' WHERE id = ? AND status IN ('BOOKED', 'SHIPPING')`,
                [rnt.id]
              );
              if (rnt.customer_id) {
                const [existingEarn] = await conn.query<RowDataPacket[]>(
                  `SELECT id FROM point_transactions WHERE rental_id = ? AND type = 'EARN' LIMIT 1`,
                  [rnt.id]
                );
                if (existingEarn.length === 0) {
                  const earnRes = await earnPointsAndUpdateTierInTx(conn, {
                    userId: Number(rnt.customer_id),
                    spentAmount: Number(rnt.total_rental_fee),
                    rentalId: rnt.id,
                    description: `Tích điểm giao đơn thuê ${rnt.rental_code}`,
                  });
                  earnedPoints = earnRes.earnedPoints;
                }
              }
            }
          }
        }

        await writeAuditLog(
          req.user!.userId,
          'UPDATE_SHIPMENT_STATUS',
          'shipments',
          shipmentId,
          { status: s.status, is_cod_collected: Boolean(s.is_cod_collected) },
          {
            status: nextStatus,
            is_cod_collected: nextCodCollected,
            earned_points: earnedPoints,
            failure_reason: cleanReason || null,
          },
          { conn, ipAddress: req.ip }
        );

        return {
          tracking_code: s.tracking_code,
          status: nextStatus,
          is_cod_collected: nextCodCollected,
          earned_points: earnedPoints,
          failure_reason: cleanReason || null,
        };
      });

      res.json({
        message:
          outcome.status === 'FAILED' && outcome.failure_reason
            ? `Đã báo giao thất bại vận đơn ${outcome.tracking_code} (${outcome.failure_reason}).`
            : `Đã cập nhật vận đơn ${outcome.tracking_code} -> ${outcome.status}.`,
        ...outcome,
      });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error('[SHIPMENTS/STATUS]', err);
      res.status(500).json({ error: 'Không thể cập nhật vận đơn.' });
    }
  }
);

router.patch(
  '/:id/reconcile-cod',
  requireRole(['ADMIN', 'SHOP_MANAGER', 'ACCOUNTANT']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const shipmentId = Number(req.params.id);
      await withTransaction(async (conn) => {
        const [rows] = await conn.query<RowDataPacket[]>(
          `SELECT * FROM shipments WHERE id = ? FOR UPDATE`,
          [shipmentId]
        );
        if (rows.length === 0) throw new HttpError(404, 'Không tìm thấy vận đơn.');
        const s = rows[0];

        await conn.query(
          `UPDATE shipments SET is_cod_collected = TRUE WHERE id = ?`,
          [shipmentId]
        );
        await writeAuditLog(
          req.user!.userId,
          'RECONCILE_SHIPMENT_COD',
          'shipments',
          shipmentId,
          { is_cod_collected: Boolean(s.is_cod_collected) },
          { is_cod_collected: true, cod_amount: s.cod_amount },
          { conn, ipAddress: req.ip }
        );
      });
      res.json({ message: 'Kế toán đã xác nhận thu tiền COD từ Shipper.' });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error('[SHIPMENTS/RECONCILE_COD]', err);
      res.status(500).json({ error: 'Không thể đối soát COD.' });
    }
  }
);

export default router;
