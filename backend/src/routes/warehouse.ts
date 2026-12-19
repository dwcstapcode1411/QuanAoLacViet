import { Router, Response } from 'express';
import { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { pool, withTransaction } from '../config/db';
import { AuthenticatedRequest, requireRole } from '../middleware/auth';
import { generateBusinessCode, HttpError } from '../utils/pricing';
import { writeAuditLog } from '../utils/settings';

const router = Router();

router.get(
  '/packing-queue',
  requireRole(['ADMIN', 'WAREHOUSE_STAFF', 'INVENTORY_MANAGER', 'SHOP_MANAGER']),
  async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const [orders] = await pool.query<RowDataPacket[]>(
        `SELECT o.*, cu.full_name AS customer_name, cu.phone AS customer_phone, la.member_code
         FROM orders o
         LEFT JOIN users cu ON cu.id = o.customer_id
         LEFT JOIN loyalty_accounts la ON la.user_id = o.customer_id
         WHERE o.order_status = 'PENDING'
         ORDER BY o.created_at ASC, o.id ASC`
      );

      if (orders.length === 0) {
        res.json({ orders: [] });
        return;
      }

      const orderIds = orders.map((o) => o.id);
      const [items] = await pool.query<RowDataPacket[]>(
        `SELECT oi.*, pv.sku, pv.color, pv.size, pv.qr_token, p.name AS product_name
         FROM order_items oi
         JOIN product_variants pv ON pv.id = oi.variant_id
         JOIN products p ON p.id = pv.product_id
         WHERE oi.order_id IN (${orderIds.map(() => '?').join(',')})
         ORDER BY oi.id ASC`,
        orderIds
      );

      const itemMap = new Map<number, RowDataPacket[]>();
      for (const it of items) {
        const list = itemMap.get(it.order_id) ?? [];
        list.push(it);
        itemMap.set(it.order_id, list);
      }

      res.json({
        orders: orders.map((o) => ({
          ...o,
          items: itemMap.get(o.id) ?? [],
        })),
      });
    } catch (err) {
      console.error('[WAREHOUSE/PACKING_QUEUE]', err);
      res.status(500).json({ error: 'Không thể tải danh sách đơn chờ đóng gói.' });
    }
  }
);

router.patch(
  '/pack/:orderId',
  requireRole(['ADMIN', 'WAREHOUSE_STAFF', 'INVENTORY_MANAGER', 'SHOP_MANAGER']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const orderId = Number(req.params.orderId);
      const { shipper_id } = (req.body || {}) as { shipper_id?: number | null };

      const result = await withTransaction(async (conn) => {
        const [oRows] = await conn.query<RowDataPacket[]>(
          `SELECT o.*, u.full_name, u.phone
           FROM orders o
           LEFT JOIN users u ON u.id = o.customer_id
           WHERE o.id = ?
           FOR UPDATE`,
          [orderId]
        );
        if (oRows.length === 0) {
          throw new HttpError(404, 'Không tìm thấy đơn hàng.');
        }

        const order = oRows[0];
        if (order.order_status !== 'PENDING') {
          throw new HttpError(
            400,
            `Đơn hàng ${order.order_code} hiện ở trạng thái ${order.order_status}, không phải PENDING.`
          );
        }

        await conn.query(
          `UPDATE orders SET order_status = 'PACKING' WHERE id = ?`,
          [orderId]
        );

        const [existingShipment] = await conn.query<RowDataPacket[]>(
          `SELECT * FROM shipments WHERE reference_type = 'ORDER' AND reference_id = ? LIMIT 1`,
          [orderId]
        );

        let shipmentInfo: Record<string, unknown>;
        if (existingShipment.length > 0) {
          shipmentInfo = existingShipment[0];
        } else {
          let resolvedShipperId = shipper_id ?? null;
          if (!resolvedShipperId) {
            const [sRows] = await conn.query<RowDataPacket[]>(
              `SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id
               WHERE r.code = 'SHIPPER' AND u.is_active = TRUE
               ORDER BY u.id ASC LIMIT 1`
            );
            if (sRows.length > 0) resolvedShipperId = Number(sRows[0].id);
          }

          const trackingCode = generateBusinessCode('LV-TRK');
          const recipientName = order.full_name || 'Khách hàng Lạc Việt';
          const recipientPhone = order.phone || '0900000000';
          const address = order.shipping_address || 'Giao tận nơi';
          const codAmount =
            order.payment_method === 'COD' && order.payment_status === 'UNPAID'
              ? Number(order.total_amount)
              : 0;

          const [ins] = await conn.query<ResultSetHeader>(
            `INSERT INTO shipments
              (tracking_code, reference_type, reference_id, shipper_id, recipient_name, recipient_phone, address, cod_amount, is_cod_collected, status)
             VALUES (?, 'ORDER', ?, ?, ?, ?, ?, ?, FALSE, 'WAITING_PICKUP')`,
            [
              trackingCode,
              orderId,
              resolvedShipperId,
              recipientName,
              recipientPhone,
              address,
              codAmount,
            ]
          );

          shipmentInfo = {
            id: ins.insertId,
            tracking_code: trackingCode,
            status: 'WAITING_PICKUP',
            cod_amount: codAmount,
            shipper_id: resolvedShipperId,
          };
        }

        await writeAuditLog(
          req.user!.userId,
          'WAREHOUSE_PACK_ORDER',
          'orders',
          orderId,
          { order_status: 'PENDING' },
          { order_status: 'PACKING', tracking_code: shipmentInfo.tracking_code },
          { conn, ipAddress: req.ip }
        );

        return {
          order_id: orderId,
          order_code: order.order_code,
          order_status: 'PACKING',
          shipment: shipmentInfo,
        };
      });

      res.json({
        message: `Đã đóng gói đơn ${result.order_code} & tự động tạo vận đơn ${result.shipment.tracking_code} (WAITING_PICKUP).`,
        ...result,
      });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error('[WAREHOUSE/PACK]', err);
      res.status(500).json({ error: 'Không thể xác nhận đóng gói đơn hàng.' });
    }
  }
);

export default router;
