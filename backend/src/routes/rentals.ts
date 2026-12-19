import { Router, Response } from 'express';
import { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { pool, withTransaction } from '../config/db';
import { AuthenticatedRequest, optionalAuth, requireRole } from '../middleware/auth';
import {
  earnPointsAndUpdateTierInTx,
  generateBusinessCode,
  HttpError,
  redeemPointsInTx,
  validateAndComputePromotion,
} from '../utils/pricing';
import {
  getSystemConfig,
  recordInventoryTransaction,
  writeAuditLog,
} from '../utils/settings';

const router = Router();

function computeRentalDays(startDateStr: string, endDateStr: string): number {
  const start = new Date(startDateStr);
  const end = new Date(endDateStr);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw new HttpError(400, 'Ngày nhận hoặc ngày trả dự kiến không hợp lệ.');
  }
  const diffDays = Math.round((end.getTime() - start.getTime()) / 86400000);
  if (diffDays < 0) {
    throw new HttpError(400, 'Ngày trả đồ phải lớn hơn hoặc bằng ngày nhận đồ.');
  }
  return Math.max(1, diffDays);
}

router.get('/', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.user) {
      res.status(401).json({ error: 'Vui lòng đăng nhập để xem hợp đồng thuê.' });
      return;
    }

    const isCustomer = req.user.role === 'CUSTOMER';
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (isCustomer) {
      conditions.push('r.customer_id = ?');
      params.push(req.user.userId);
    }

    const { status, channel } = req.query as { status?: string; channel?: string };
    if (status && status !== 'ALL') {
      conditions.push('r.status = ?');
      params.push(status);
    }
    if (channel && channel !== 'ALL') {
      conditions.push('r.channel = ?');
      params.push(channel);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const [rentalRows] = await pool.query<RowDataPacket[]>(
      `SELECT r.*, la.member_code, la.tier AS customer_tier, st.full_name AS staff_name
       FROM rentals r
       LEFT JOIN loyalty_accounts la ON la.user_id = r.customer_id
       LEFT JOIN users st ON st.id = r.staff_id
       ${where}
       ORDER BY r.created_at DESC, r.id DESC
       LIMIT 100`,
      params
    );

    if (rentalRows.length === 0) {
      res.json({ rentals: [] });
      return;
    }

    const rentalIds = rentalRows.map((r) => r.id);
    const [itemRows] = await pool.query<RowDataPacket[]>(
      `SELECT ri.*, pv.sku, pv.color, pv.size, pv.qr_token,
              p.id AS product_id, p.name AS product_name, p.image_url
       FROM rental_items ri
       JOIN product_variants pv ON pv.id = ri.variant_id
       JOIN products p ON p.id = pv.product_id
       WHERE ri.rental_id IN (${rentalIds.map(() => '?').join(',')})
       ORDER BY ri.id ASC`,
      rentalIds
    );

    const itemsMap = new Map<number, RowDataPacket[]>();
    for (const item of itemRows) {
      const list = itemsMap.get(item.rental_id) ?? [];
      list.push(item);
      itemsMap.set(item.rental_id, list);
    }

    const [shipRows] = await pool.query<RowDataPacket[]>(
      `SELECT s.*, u.full_name AS shipper_name, u.phone AS shipper_phone
       FROM shipments s
       LEFT JOIN users u ON u.id = s.shipper_id
       WHERE s.reference_type IN ('RENTAL_DELIVERY', 'RENTAL_PICKUP')
         AND s.reference_id IN (${rentalIds.map(() => '?').join(',')})
       ORDER BY s.id DESC`,
      rentalIds
    );
    const shipMap = new Map<number, RowDataPacket>();
    for (const sh of shipRows) {
      if (!shipMap.has(sh.reference_id)) {
        shipMap.set(sh.reference_id, sh);
      }
    }

    res.json({
      rentals: rentalRows.map((r) => ({
        ...r,
        items: itemsMap.get(r.id) ?? [],
        shipment: shipMap.get(r.id) ?? null,
      })),
    });
  } catch (err) {
    console.error('[RENTALS/LIST]', err);
    res.status(500).json({ error: 'Không thể tải danh sách hợp đồng thuê.' });
  }
});

router.post('/', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const {
      items,
      customer_id,
      member_code,
      customer_name,
      customer_phone,
      channel,
      start_date,
      end_date,
      promotion_code,
      points_redeemed,
      shipping_address,
      delivery_type,
      is_delivery,
    } = req.body as {
      items?: Array<{ variant_id: number; quantity: number; condition_note?: string }>;
      customer_id?: number | null;
      member_code?: string;
      customer_name?: string;
      customer_phone?: string;
      channel?: 'ONLINE_WEB' | 'POS_OFFLINE';
      start_date?: string;
      end_date?: string;
      promotion_code?: string;
      points_redeemed?: number;
      shipping_address?: string;
      delivery_type?: 'HOME_DELIVERY' | 'STORE_PICKUP';
      is_delivery?: boolean;
    };

    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Vui lòng chọn ít nhất một trang phục thuê.' });
      return;
    }
    if (!start_date || !end_date) {
      res.status(400).json({ error: 'Vui lòng chọn ngày nhận và ngày trả dự kiến.' });
      return;
    }

    const rentalDays = computeRentalDays(start_date, end_date);
    const reqChannel = channel === 'POS_OFFLINE' ? 'POS_OFFLINE' : 'ONLINE_WEB';
    const isStaff = ['ADMIN', 'SHOP_MANAGER', 'SALES_STAFF'].includes(
      req.user?.role || ''
    );
    if (reqChannel === 'POS_OFFLINE' && !isStaff) {
      res
        .status(403)
        .json({ error: 'Chỉ nhân viên POS/Quản lý mới được lập phiếu thuê tại quầy.' });
      return;
    }

    const rentalCode = generateBusinessCode('LV-RNT');

    const result = await withTransaction(async (conn) => {
      let resolvedCustomerId: number | null = null;
      let resolvedName = customer_name?.trim() || '';
      let resolvedPhone = customer_phone?.trim() || '';

      if (isStaff) {
        if (customer_id) {
          resolvedCustomerId = Number(customer_id);
        } else if (member_code?.trim()) {
          const [mRows] = await conn.query<RowDataPacket[]>(
            `SELECT u.id, u.full_name, u.phone
             FROM loyalty_accounts la
             JOIN users u ON u.id = la.user_id
             WHERE la.member_code = ?
             LIMIT 1`,
            [member_code.trim().toUpperCase()]
          );
          if (mRows.length === 0) {
            throw new HttpError(404, `Không tìm thấy thẻ thành viên "${member_code}".`);
          }
          resolvedCustomerId = Number(mRows[0].id);
          if (!resolvedName) resolvedName = mRows[0].full_name;
          if (!resolvedPhone) resolvedPhone = mRows[0].phone;
        }
      } else if (req.user) {
        resolvedCustomerId = req.user.userId;
        const [uRows] = await conn.query<RowDataPacket[]>(
          `SELECT full_name, phone FROM users WHERE id = ? LIMIT 1`,
          [req.user.userId]
        );
        if (!resolvedName && uRows[0]) resolvedName = uRows[0].full_name;
        if (!resolvedPhone && uRows[0]) resolvedPhone = uRows[0].phone;
      }

      if (!resolvedName || !resolvedPhone) {
        throw new HttpError(400, 'Vui lòng cung cấp họ tên và số điện thoại khách thuê.');
      }

      let customerTier: string | null = null;
      if (resolvedCustomerId) {
        const [loyRows] = await conn.query<RowDataPacket[]>(
          `SELECT tier FROM loyalty_accounts WHERE user_id = ? LIMIT 1`,
          [resolvedCustomerId]
        );
        if (loyRows.length > 0) customerTier = loyRows[0].tier;
      }
      const isDepositWaived = customerTier === 'GOLD';

      const staffId = isStaff ? req.user!.userId : null;
      let rentalSubtotal = 0;
      let totalDeposit = 0;
      const preparedItems: Array<{
        variantId: number;
        quantity: number;
        dailyPrice: number;
        depositPrice: number;
        conditionNote: string;
      }> = [];

      for (const reqItem of items) {
        const qty = Math.max(1, Math.floor(Number(reqItem.quantity || 0)));
        const variantId = Number(reqItem.variant_id);

        const [vRows] = await conn.query<RowDataPacket[]>(
          `SELECT pv.id, pv.sku, pv.available_qty, p.name, p.listing_type,
                  p.rental_price_per_day, p.deposit_amount, p.is_active
           FROM product_variants pv
           JOIN products p ON p.id = pv.product_id
           WHERE pv.id = ?
           FOR UPDATE`,
          [variantId]
        );

        if (vRows.length === 0) {
          throw new HttpError(404, `Không tìm thấy biến thể #${variantId}.`);
        }

        const v = vRows[0];
        if (!v.is_active) {
          throw new HttpError(400, `Mẫu "${v.name}" hiện tạm ngưng.`);
        }
        if (v.listing_type === 'SALE_ONLY') {
          throw new HttpError(400, `"${v.name}" chỉ bán, không cho thuê.`);
        }
        if (Number(v.available_qty) < qty) {
          throw new HttpError(400, `Mẫu ${v.name} (${v.sku}) chỉ còn ${v.available_qty} bộ sẵn.`);
        }

        await conn.query(
          `UPDATE product_variants
           SET available_qty = available_qty - ?,
               rented_qty = rented_qty + ?
           WHERE id = ?`,
          [qty, qty, variantId]
        );
        await recordInventoryTransaction(conn, {
          variantId,
          transactionType: 'RENT_OUT',
          quantity: qty,
          performedBy: staffId ?? resolvedCustomerId,
          note: `Xuất cho thuê ${rentalCode}`,
        });

        const dailyPrice = Number(v.rental_price_per_day);
        const depositPrice = isDepositWaived ? 0 : Number(v.deposit_amount);
        rentalSubtotal += dailyPrice * rentalDays * qty;
        totalDeposit += depositPrice * qty;

        preparedItems.push({
          variantId,
          quantity: qty,
          dailyPrice,
          depositPrice,
          conditionNote:
            reqItem.condition_note?.trim() ||
            (isDepositWaived
              ? 'Khách hạng GOLD miễn tiền cọc'
              : 'Đã kiểm tra đường may & phụ kiện trước giao'),
        });
      }

      let promoCodeApplied: string | null = null;
      let discountAmount = 0;
      if (promotion_code?.trim()) {
        const promoRes = await validateAndComputePromotion(
          conn,
          promotion_code,
          rentalSubtotal,
          'RENTAL'
        );
        promoCodeApplied = promoRes.code;
        discountAmount = promoRes.discountAmount;
      }

      const afterPromo = Math.max(0, rentalSubtotal - discountAmount);

      let pointsRedeemed = 0;
      let pointsDiscountVnd = 0;
      if (points_redeemed && Number(points_redeemed) > 0) {
        if (!resolvedCustomerId) {
          throw new HttpError(400, 'Cần tài khoản/thẻ thành viên để đổi điểm.');
        }
        const redeemRes = await redeemPointsInTx(conn, {
          userId: resolvedCustomerId,
          requestedPoints: Number(points_redeemed),
          maxRedeemableVnd: afterPromo,
          description: `Đổi điểm giảm phí thuê hợp đồng ${rentalCode}`,
        });
        pointsRedeemed = redeemRes.pointsRedeemed;
        pointsDiscountVnd = redeemRes.pointsDiscountVnd;
      }

      const totalRentalFee = Math.max(0, afterPromo - pointsDiscountVnd);

      const cleanAddress = shipping_address?.trim() || '';
      const isHomeDelivery =
        delivery_type === 'HOME_DELIVERY' ||
        is_delivery === true ||
        (reqChannel === 'ONLINE_WEB' &&
          delivery_type !== 'STORE_PICKUP' &&
          Boolean(cleanAddress) &&
          !cleanAddress.toLowerCase().includes('nhận tại cửa hàng'));

      const initialStatus = isHomeDelivery
        ? 'SHIPPING'
        : reqChannel === 'POS_OFFLINE'
        ? 'ACTIVE'
        : 'BOOKED';
      const finalAddress =
        cleanAddress ||
        (reqChannel === 'POS_OFFLINE'
          ? 'Nhận trực tiếp tại cửa hàng'
          : 'Nhận tại cửa hàng Lạc Việt');
      const initialDepositStatus = isDepositWaived ? 'REFUNDED' : 'HELD';

      const [rentalInsert] = await conn.query<ResultSetHeader>(
        `INSERT INTO rentals
          (rental_code, customer_id, customer_name, customer_phone, staff_id, channel,
           start_date, end_date, promotion_code, discount_amount, points_redeemed,
           total_rental_fee, total_deposit, deposit_status, penalty_fee, status, shipping_address)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0.00, ?, ?)`,
        [
          rentalCode,
          resolvedCustomerId,
          resolvedName,
          resolvedPhone,
          staffId,
          reqChannel,
          start_date.slice(0, 10),
          end_date.slice(0, 10),
          promoCodeApplied,
          discountAmount,
          pointsRedeemed,
          totalRentalFee,
          totalDeposit,
          initialDepositStatus,
          initialStatus,
          finalAddress,
        ]
      );
      const rentalId = rentalInsert.insertId;

      if (pointsRedeemed > 0 && resolvedCustomerId) {
        await conn.query(
          `UPDATE point_transactions
           SET rental_id = ?
           WHERE user_id = ? AND type = 'REDEEM' AND rental_id IS NULL AND description LIKE ?
           ORDER BY id DESC LIMIT 1`,
          [rentalId, resolvedCustomerId, `%${rentalCode}%`]
        );
      }

      for (const item of preparedItems) {
        await conn.query(
          `INSERT INTO rental_items (rental_id, variant_id, quantity, daily_price, deposit_price, condition_note)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            rentalId,
            item.variantId,
            item.quantity,
            item.dailyPrice,
            item.depositPrice,
            item.conditionNote,
          ]
        );
      }

      let createdShipment: Record<string, unknown> | null = null;
      if (isHomeDelivery) {
        const [sRows] = await conn.query<RowDataPacket[]>(
          `SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id
           WHERE r.code = 'SHIPPER' AND u.is_active = TRUE
           ORDER BY u.id ASC LIMIT 1`
        );
        const defaultShipperId = sRows.length > 0 ? Number(sRows[0].id) : null;
        const trackingCode = generateBusinessCode('LV-TRK');
        const codAmount = totalRentalFee + totalDeposit;

        const [shipIns] = await conn.query<ResultSetHeader>(
          `INSERT INTO shipments
            (tracking_code, reference_type, reference_id, shipper_id, recipient_name, recipient_phone, address, cod_amount, is_cod_collected, status)
           VALUES (?, 'RENTAL_DELIVERY', ?, ?, ?, ?, ?, ?, FALSE, 'WAITING_PICKUP')`,
          [
            trackingCode,
            rentalId,
            defaultShipperId,
            resolvedName,
            resolvedPhone,
            finalAddress,
            codAmount,
          ]
        );

        createdShipment = {
          id: shipIns.insertId,
          tracking_code: trackingCode,
          reference_type: 'RENTAL_DELIVERY',
          cod_amount: codAmount,
          status: 'WAITING_PICKUP',
        };
      }

      return {
        id: rentalId,
        rental_code: rentalCode,
        rental_days: rentalDays,
        customer_tier: customerTier,
        deposit_waived: isDepositWaived,
        subtotal_rental_fee: rentalSubtotal,
        discount_amount: discountAmount,
        points_redeemed: pointsRedeemed,
        total_rental_fee: totalRentalFee,
        total_deposit: totalDeposit,
        deposit_status: initialDepositStatus,
        status: initialStatus,
        shipment: createdShipment,
      };
    });

    res.status(201).json(result);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    console.error('[RENTALS/CREATE]', err);
    res.status(500).json({ error: 'Không thể tạo hợp đồng thuê.' });
  }
});

router.patch(
  '/:id/pickup',
  requireRole(['ADMIN', 'SHOP_MANAGER', 'SALES_STAFF', 'WAREHOUSE_STAFF']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const rentalId = Number(req.params.id);
      await withTransaction(async (conn) => {
        const [rows] = await conn.query<RowDataPacket[]>(
          `SELECT id, status FROM rentals WHERE id = ? FOR UPDATE`,
          [rentalId]
        );
        if (rows.length === 0) {
          throw new HttpError(404, 'Không tìm thấy hợp đồng thuê.');
        }
        if (rows[0].status !== 'BOOKED') {
          throw new HttpError(400, 'Chỉ hợp đồng trạng thái BOOKED mới bàn giao trực tiếp.');
        }
        await conn.query(
          `UPDATE rentals SET status = 'ACTIVE', staff_id = COALESCE(staff_id, ?) WHERE id = ?`,
          [req.user!.userId, rentalId]
        );
      });
      res.json({ message: 'Đã xác nhận bàn giao trang phục cho khách (ACTIVE).' });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error('[RENTALS/PICKUP]', err);
      res.status(500).json({ error: 'Không thể xác nhận bàn giao đồ.' });
    }
  }
);

router.patch(
  '/:id/return',
  requireRole([
    'ADMIN',
    'SHOP_MANAGER',
    'SALES_STAFF',
    'WAREHOUSE_STAFF',
    'INVENTORY_MANAGER',
  ]),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const rentalId = Number(req.params.id);
      const { penalty_fee, condition_note, actual_return_date } = req.body as {
        penalty_fee?: number;
        condition_note?: string;
        actual_return_date?: string;
      };

      const returnDateStr = actual_return_date
        ? actual_return_date.slice(0, 10)
        : new Date().toISOString().slice(0, 10);

      const outcome = await withTransaction(async (conn) => {
        const cfg = await getSystemConfig(conn);
        const [rows] = await conn.query<RowDataPacket[]>(
          `SELECT * FROM rentals WHERE id = ? FOR UPDATE`,
          [rentalId]
        );
        if (rows.length === 0) {
          throw new HttpError(404, 'Không tìm thấy hợp đồng thuê.');
        }
        const rental = rows[0];
        if (!['ACTIVE', 'OVERDUE', 'BOOKED', 'SHIPPING'].includes(rental.status)) {
          throw new HttpError(
            400,
            `Hợp đồng hiện ở trạng thái ${rental.status}, không thể trả đồ.`
          );
        }

        const endDt = new Date(rental.end_date);
        const retDt = new Date(returnDateStr);
        const lateDays = Math.max(
          0,
          Math.round((retDt.getTime() - endDt.getTime()) / 86400000)
        );
        const autoLatePenalty = lateDays * cfg.rental_late_penalty_per_day;
        const finalPenalty =
          penalty_fee !== undefined && penalty_fee !== null
            ? Math.max(0, Number(penalty_fee))
            : autoLatePenalty;

        const nextDepositStatus = finalPenalty > 0 ? 'DEDUCTED' : 'REFUNDED';

        await conn.query(
          `UPDATE rentals
           SET status = 'RETURNED',
               actual_return_date = ?,
               penalty_fee = ?,
               deposit_status = ?
           WHERE id = ?`,
          [returnDateStr, finalPenalty, nextDepositStatus, rentalId]
        );

        if (condition_note?.trim()) {
          await conn.query(
            `UPDATE rental_items SET condition_note = ? WHERE rental_id = ?`,
            [condition_note.trim(), rentalId]
          );
        }

        const [items] = await conn.query<RowDataPacket[]>(
          `SELECT variant_id, quantity FROM rental_items WHERE rental_id = ?`,
          [rentalId]
        );
        for (const item of items) {
          await conn.query(
            `UPDATE product_variants
             SET rented_qty = GREATEST(0, rented_qty - ?),
                 laundry_qty = laundry_qty + ?
             WHERE id = ?`,
            [item.quantity, item.quantity, item.variant_id]
          );
          await recordInventoryTransaction(conn, {
            variantId: item.variant_id,
            transactionType: 'RETURN_TO_LAUNDRY',
            quantity: item.quantity,
            performedBy: req.user!.userId,
            note: `Trả đồ thuê ${rental.rental_code} chuyển xưởng giặt hấp`,
          });
        }

        let earnedPoints = 0;
        if (rental.customer_id) {
          const [existingEarn] = await conn.query<RowDataPacket[]>(
            `SELECT id FROM point_transactions WHERE rental_id = ? AND type = 'EARN' LIMIT 1`,
            [rentalId]
          );
          if (existingEarn.length === 0) {
            const earnRes = await earnPointsAndUpdateTierInTx(conn, {
              userId: Number(rental.customer_id),
              spentAmount: Number(rental.total_rental_fee) + finalPenalty,
              rentalId,
              description: `Tích điểm hoàn tất thuê cổ phục ${rental.rental_code}`,
            });
            earnedPoints = earnRes.earnedPoints;
          }
        }

        const refundDeposit = Math.max(0, Number(rental.total_deposit) - finalPenalty);

        await writeAuditLog(
          req.user!.userId,
          'RENTAL_RETURN_DEPOSIT',
          'rentals',
          rentalId,
          { status: rental.status, deposit_status: rental.deposit_status },
          {
            status: 'RETURNED',
            deposit_status: nextDepositStatus,
            penalty_fee: finalPenalty,
            refund_deposit: refundDeposit,
          },
          { conn, ipAddress: req.ip }
        );

        return {
          rental_code: rental.rental_code,
          late_days: lateDays,
          penalty_fee: finalPenalty,
          deposit_status: nextDepositStatus,
          refund_deposit: refundDeposit,
          earned_points: earnedPoints,
        };
      });

      res.json({
        message: `Đã nhận trả đồ ${outcome.rental_code} & chuyển xưởng giặt hấp. Phạt trễ: ${outcome.penalty_fee.toLocaleString('vi-VN')}đ. Hoàn cọc: ${outcome.refund_deposit.toLocaleString('vi-VN')}đ.`,
        ...outcome,
      });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error('[RENTALS/RETURN]', err);
      res.status(500).json({ error: 'Không thể xử lý trả đồ thuê.' });
    }
  }
);

router.patch(
  '/:id/cancel',
  requireRole(['ADMIN', 'SHOP_MANAGER', 'SALES_STAFF', 'CUSTOMER']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const rentalId = Number(req.params.id);
      await withTransaction(async (conn) => {
        const [rows] = await conn.query<RowDataPacket[]>(
          `SELECT * FROM rentals WHERE id = ? FOR UPDATE`,
          [rentalId]
        );
        if (rows.length === 0) {
          throw new HttpError(404, 'Không tìm thấy hợp đồng thuê.');
        }
        const rental = rows[0];
        if (req.user!.role === 'CUSTOMER' && rental.customer_id !== req.user!.userId) {
          throw new HttpError(403, 'Bạn không có quyền hủy hợp đồng này.');
        }
        if (rental.status !== 'BOOKED') {
          throw new HttpError(400, 'Chỉ được hủy hợp đồng ở trạng thái BOOKED.');
        }

        await conn.query(
          `UPDATE rentals SET status = 'CANCELLED', deposit_status = 'REFUNDED' WHERE id = ?`,
          [rentalId]
        );

        const [items] = await conn.query<RowDataPacket[]>(
          `SELECT variant_id, quantity FROM rental_items WHERE rental_id = ?`,
          [rentalId]
        );
        for (const item of items) {
          await conn.query(
            `UPDATE product_variants
             SET rented_qty = GREATEST(0, rented_qty - ?),
                 available_qty = available_qty + ?
             WHERE id = ?`,
            [item.quantity, item.quantity, item.variant_id]
          );
          await recordInventoryTransaction(conn, {
            variantId: item.variant_id,
            transactionType: 'ADJUSTMENT',
            quantity: item.quantity,
            performedBy: req.user!.userId,
            note: `Hoàn kho do hủy đặt thuê ${rental.rental_code}`,
          });
        }

        if (rental.customer_id && Number(rental.points_redeemed) > 0) {
          await conn.query(
            `UPDATE loyalty_accounts SET points_balance = points_balance + ? WHERE user_id = ?`,
            [rental.points_redeemed, rental.customer_id]
          );
          await conn.query(
            `INSERT INTO point_transactions (user_id, rental_id, type, points, description)
             VALUES (?, ?, 'EARN', ?, ?)`,
            [
              rental.customer_id,
              rentalId,
              rental.points_redeemed,
              `Hoàn ${rental.points_redeemed} điểm do hủy đặt thuê ${rental.rental_code}`,
            ]
          );
        }

        await writeAuditLog(
          req.user!.userId,
          'CANCEL_RENTAL',
          'rentals',
          rentalId,
          { status: rental.status },
          { status: 'CANCELLED' },
          { conn, ipAddress: req.ip }
        );
      });

      res.json({ message: 'Đã hủy hợp đồng thuê và hoàn kho.' });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error('[RENTALS/CANCEL]', err);
      res.status(500).json({ error: 'Không thể hủy hợp đồng thuê.' });
    }
  }
);

export default router;
