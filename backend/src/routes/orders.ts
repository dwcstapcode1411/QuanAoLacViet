import { Router, Response } from 'express';
import { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { pool, withTransaction } from '../config/db';
import { AuthenticatedRequest, optionalAuth, requireRole } from '../middleware/auth';
import {
  earnPointsAndUpdateTierInTx,
  generateBusinessCode,
  HttpError,
  redeemPointsInTx,
  validateAndComputePromotion,
} from '../utils/pricing';
import { recordInventoryTransaction, writeAuditLog } from '../utils/settings';

const router = Router();

interface OrderPayloadInput {
  items?: Array<{ variant_id: number; quantity: number }>;
  channel?: 'ONLINE_WEB' | 'POS_OFFLINE';
  payment_method?: 'CASH' | 'QR_TRANSFER' | 'COD';
  promotion_code?: string;
  points_redeemed?: number;
  customer_id?: number | null;
  member_code?: string;
  shipping_address?: string;
  shift_id?: number | null;
  offline_code?: string;
  client_order_code?: string;
  created_at?: string;
}

async function processOrderCreationInTx(
  conn: PoolConnection,
  req: AuthenticatedRequest,
  body: OrderPayloadInput,
  options?: { forceOfflinePos?: boolean }
) {
  const {
    items,
    channel,
    payment_method,
    promotion_code,
    points_redeemed,
    customer_id,
    member_code,
    shipping_address,
    shift_id,
    offline_code,
    client_order_code,
    created_at,
  } = body;

  if (!Array.isArray(items) || items.length === 0) {
    throw new HttpError(400, 'Giỏ hàng mua sắm đang trống.');
  }

  const reqChannel = options?.forceOfflinePos
    ? 'POS_OFFLINE'
    : channel === 'POS_OFFLINE'
    ? 'POS_OFFLINE'
    : 'ONLINE_WEB';
  const isStaff = ['ADMIN', 'SHOP_MANAGER', 'SALES_STAFF'].includes(
    req.user?.role || ''
  );
  if (reqChannel === 'POS_OFFLINE' && !isStaff) {
    throw new HttpError(403, 'Chỉ nhân viên bán hàng/Quản lý mới được lập đơn POS.');
  }

  const customCode = (offline_code || client_order_code)?.trim().toUpperCase();
  const orderCode = customCode || generateBusinessCode('LV-ORD');

  if (customCode) {
    const [existingOrder] = await conn.query<RowDataPacket[]>(
      `SELECT id, order_code, total_amount, payment_status, order_status
       FROM orders WHERE order_code = ? LIMIT 1`,
      [customCode]
    );
    if (existingOrder.length > 0) {
      return {
        ...existingOrder[0],
        already_synced: true,
        earned_points: 0,
      };
    }
  }

  const payMethod = payment_method || (reqChannel === 'POS_OFFLINE' ? 'CASH' : 'QR_TRANSFER');

  let resolvedCustomerId: number | null = null;
  if (isStaff) {
    if (customer_id) {
      resolvedCustomerId = Number(customer_id);
    } else if (member_code?.trim()) {
      const [mRows] = await conn.query<RowDataPacket[]>(
        `SELECT user_id FROM loyalty_accounts WHERE member_code = ? LIMIT 1`,
        [member_code.trim().toUpperCase()]
      );
      if (mRows.length === 0) {
        throw new HttpError(404, `Không tìm thấy thẻ thành viên "${member_code}".`);
      }
      resolvedCustomerId = Number(mRows[0].user_id);
    }
  } else if (req.user) {
    resolvedCustomerId = req.user.userId;
  }

  const staffId = isStaff ? req.user!.userId : null;
  let resolvedShiftId: number | null = shift_id ? Number(shift_id) : null;
  if (!resolvedShiftId && reqChannel === 'POS_OFFLINE' && staffId) {
    const [sRows] = await conn.query<RowDataPacket[]>(
      `SELECT id FROM pos_shifts WHERE staff_id = ? AND closed_at IS NULL ORDER BY opened_at DESC LIMIT 1`,
      [staffId]
    );
    if (sRows.length > 0) resolvedShiftId = Number(sRows[0].id);
  }

  let subtotal = 0;
  const preparedItems: Array<{
    variantId: number;
    quantity: number;
    unitPrice: number;
    sku: string;
  }> = [];

  for (const reqItem of items) {
    const qty = Math.max(1, Math.floor(Number(reqItem.quantity || 0)));
    const variantId = Number(reqItem.variant_id);

    const [vRows] = await conn.query<RowDataPacket[]>(
      `SELECT pv.id, pv.sku, pv.available_qty, p.name, p.listing_type, p.base_price, p.is_active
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
      throw new HttpError(400, `Sản phẩm "${v.name}" hiện ngừng kinh doanh.`);
    }
    if (v.listing_type === 'RENT_ONLY') {
      throw new HttpError(400, `"${v.name}" là mẫu chỉ cho thuê, không hỗ trợ mua mới.`);
    }
    if (Number(v.available_qty) < qty) {
      throw new HttpError(400, `Mẫu ${v.name} (${v.sku}) chỉ còn ${v.available_qty} sẵn kho.`);
    }

    await conn.query(
      `UPDATE product_variants SET available_qty = available_qty - ? WHERE id = ?`,
      [qty, variantId]
    );
    await recordInventoryTransaction(conn, {
      variantId,
      transactionType: 'STOCK_OUT',
      quantity: qty,
      performedBy: staffId ?? resolvedCustomerId,
      note: `Xuất bán ${reqChannel} đơn ${orderCode}`,
    });

    subtotal += Number(v.base_price) * qty;
    preparedItems.push({
      variantId,
      quantity: qty,
      unitPrice: Number(v.base_price),
      sku: v.sku,
    });
  }

  let promoCodeApplied: string | null = null;
  let discountAmount = 0;
  if (promotion_code?.trim()) {
    const promoRes = await validateAndComputePromotion(
      conn,
      promotion_code,
      subtotal,
      'SALE'
    );
    promoCodeApplied = promoRes.code;
    discountAmount = promoRes.discountAmount;
  }

  const afterPromo = Math.max(0, subtotal - discountAmount);

  let pointsRedeemed = 0;
  let pointsDiscountVnd = 0;
  if (points_redeemed && Number(points_redeemed) > 0) {
    if (!resolvedCustomerId) {
      throw new HttpError(400, 'Cần có tài khoản/thẻ thành viên để đổi điểm.');
    }
    const redeemRes = await redeemPointsInTx(conn, {
      userId: resolvedCustomerId,
      requestedPoints: Number(points_redeemed),
      maxRedeemableVnd: afterPromo,
      description: `Đổi điểm giảm giá đơn mua ${orderCode}`,
    });
    pointsRedeemed = redeemRes.pointsRedeemed;
    pointsDiscountVnd = redeemRes.pointsDiscountVnd;
  }

  const totalAmount = Math.max(0, afterPromo - pointsDiscountVnd);
  const paymentStatus =
    reqChannel === 'POS_OFFLINE' || payMethod === 'QR_TRANSFER' ? 'PAID' : 'UNPAID';
  const orderStatus = reqChannel === 'POS_OFFLINE' ? 'COMPLETED' : 'PENDING';
  const addr =
    shipping_address?.trim() ||
    (reqChannel === 'POS_OFFLINE'
      ? 'Nhận trực tiếp tại cửa hàng Lạc Việt'
      : 'Giao tận nơi (chưa ghi chú địa chỉ)');

  const createdAtParam = created_at
    ? new Date(created_at).toISOString().slice(0, 19).replace('T', ' ')
    : null;

  const [orderInsert] = await conn.query<ResultSetHeader>(
    `INSERT INTO orders
      (order_code, customer_id, staff_id, shift_id, channel, promotion_code, discount_amount, points_redeemed, total_amount, payment_method, payment_status, order_status, shipping_address, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, NOW()))`,
    [
      orderCode,
      resolvedCustomerId,
      staffId,
      resolvedShiftId,
      reqChannel,
      promoCodeApplied,
      discountAmount,
      pointsRedeemed,
      totalAmount,
      payMethod,
      paymentStatus,
      orderStatus,
      addr,
      createdAtParam,
    ]
  );
  const orderId = orderInsert.insertId;

  if (resolvedShiftId && payMethod === 'CASH' && paymentStatus === 'PAID') {
    await conn.query(
      `UPDATE pos_shifts SET system_cash_expected = system_cash_expected + ? WHERE id = ?`,
      [totalAmount, resolvedShiftId]
    );
  }

  if (pointsRedeemed > 0 && resolvedCustomerId) {
    await conn.query(
      `UPDATE point_transactions
       SET order_id = ?
       WHERE user_id = ? AND type = 'REDEEM' AND order_id IS NULL AND description LIKE ?
       ORDER BY id DESC LIMIT 1`,
      [orderId, resolvedCustomerId, `%${orderCode}%`]
    );
  }

  for (const item of preparedItems) {
    await conn.query(
      `INSERT INTO order_items (order_id, variant_id, quantity, unit_price) VALUES (?, ?, ?, ?)`,
      [orderId, item.variantId, item.quantity, item.unitPrice]
    );
  }

  let earnedPoints = 0;
  let tier: string | null = null;
  if (paymentStatus === 'PAID' && resolvedCustomerId) {
    const earnRes = await earnPointsAndUpdateTierInTx(conn, {
      userId: resolvedCustomerId,
      spentAmount: totalAmount,
      orderId,
      description: `Tích điểm đơn ${reqChannel === 'POS_OFFLINE' ? 'POS' : 'Online'} ${orderCode}`,
    });
    earnedPoints = earnRes.earnedPoints;
    tier = earnRes.newTier;
  }

  return {
    id: orderId,
    order_code: orderCode,
    subtotal,
    discount_amount: discountAmount,
    points_redeemed: pointsRedeemed,
    points_discount: pointsDiscountVnd,
    total_amount: totalAmount,
    payment_status: paymentStatus,
    order_status: orderStatus,
    earned_points: earnedPoints,
    tier,
    already_synced: false,
  };
}

router.get('/', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.user) {
      res.status(401).json({ error: 'Vui lòng đăng nhập để xem đơn hàng.' });
      return;
    }

    const isCustomer = req.user.role === 'CUSTOMER';
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (isCustomer) {
      conditions.push('o.customer_id = ?');
      params.push(req.user.userId);
    }

    const { channel, order_status, payment_status } = req.query as Record<
      string,
      string | undefined
    >;
    if (channel && channel !== 'ALL') {
      conditions.push('o.channel = ?');
      params.push(channel);
    }
    if (order_status && order_status !== 'ALL') {
      conditions.push('o.order_status = ?');
      params.push(order_status);
    }
    if (payment_status && payment_status !== 'ALL') {
      conditions.push('o.payment_status = ?');
      params.push(payment_status);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const [orderRows] = await pool.query<RowDataPacket[]>(
      `SELECT o.*,
              cu.full_name AS customer_name, cu.phone AS customer_phone, la.member_code,
              st.full_name AS staff_name
       FROM orders o
       LEFT JOIN users cu ON cu.id = o.customer_id
       LEFT JOIN loyalty_accounts la ON la.user_id = o.customer_id
       LEFT JOIN users st ON st.id = o.staff_id
       ${where}
       ORDER BY o.created_at DESC, o.id DESC
       LIMIT 100`,
      params
    );

    if (orderRows.length === 0) {
      res.json({ orders: [] });
      return;
    }

    const orderIds = orderRows.map((o) => o.id);
    const [itemRows] = await pool.query<RowDataPacket[]>(
      `SELECT oi.*, pv.sku, pv.color, pv.size, pv.qr_token,
              p.id AS product_id, p.name AS product_name, p.image_url
       FROM order_items oi
       JOIN product_variants pv ON pv.id = oi.variant_id
       JOIN products p ON p.id = pv.product_id
       WHERE oi.order_id IN (${orderIds.map(() => '?').join(',')})
       ORDER BY oi.id ASC`,
      orderIds
    );

    const itemsMap = new Map<number, RowDataPacket[]>();
    for (const item of itemRows) {
      const list = itemsMap.get(item.order_id) ?? [];
      list.push(item);
      itemsMap.set(item.order_id, list);
    }

    const [shipRows] = await pool.query<RowDataPacket[]>(
      `SELECT s.*, u.full_name AS shipper_name, u.phone AS shipper_phone
       FROM shipments s
       LEFT JOIN users u ON u.id = s.shipper_id
       WHERE s.reference_type = 'ORDER'
         AND s.reference_id IN (${orderIds.map(() => '?').join(',')})
       ORDER BY s.id DESC`,
      orderIds
    );
    const shipMap = new Map<number, RowDataPacket>();
    for (const sh of shipRows) {
      if (!shipMap.has(sh.reference_id)) {
        shipMap.set(sh.reference_id, sh);
      }
    }

    res.json({
      orders: orderRows.map((o) => ({
        ...o,
        items: itemsMap.get(o.id) ?? [],
        shipment: shipMap.get(o.id) ?? null,
      })),
    });
  } catch (err) {
    console.error('[ORDERS/LIST]', err);
    res.status(500).json({ error: 'Không thể tải danh sách đơn hàng.' });
  }
});

router.post('/', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const result = await withTransaction((conn) =>
      processOrderCreationInTx(conn, req, req.body as OrderPayloadInput)
    );
    res.status(201).json(result);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    console.error('[ORDERS/CREATE]', err);
    res.status(500).json({ error: 'Không thể tạo đơn hàng.' });
  }
});

router.post(
  '/sync-offline',
  requireRole(['SALES_STAFF', 'SHOP_MANAGER', 'ADMIN']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const payloadList: OrderPayloadInput[] = Array.isArray(req.body?.orders)
        ? req.body.orders
        : [req.body as OrderPayloadInput];

      if (payloadList.length === 0) {
        res.status(400).json({ error: 'Không có đơn hàng offline nào để đồng bộ.' });
        return;
      }

      const synced: unknown[] = [];
      for (const orderInput of payloadList) {
        const one = await withTransaction(async (conn) => {
          const created = await processOrderCreationInTx(conn, req, orderInput, {
            forceOfflinePos: true,
          });
          if (!created.already_synced) {
            await writeAuditLog(
              req.user!.userId,
              'SYNC_OFFLINE_ORDER',
              'orders',
              created.id,
              null,
              {
                order_code: created.order_code,
                total_amount: created.total_amount,
              },
              { conn, ipAddress: req.ip }
            );
          }
          return created;
        });
        synced.push(one);
      }

      res.status(201).json({
        synced_count: synced.length,
        orders: synced,
        message: `Đã đồng bộ thành công ${synced.length} đơn POS offline lên hệ thống.`,
      });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error('[ORDERS/SYNC_OFFLINE]', err);
      res.status(500).json({ error: 'Lỗi đồng bộ đơn hàng offline.' });
    }
  }
);

router.patch(
  '/:id/status',
  requireRole([
    'ADMIN',
    'SHOP_MANAGER',
    'INVENTORY_MANAGER',
    'WAREHOUSE_STAFF',
    'SALES_STAFF',
    'ACCOUNTANT',
  ]),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const orderId = Number(req.params.id);
      const { order_status, payment_status } = req.body as {
        order_status?: 'PENDING' | 'PACKING' | 'SHIPPING' | 'COMPLETED' | 'CANCELLED';
        payment_status?: 'UNPAID' | 'PAID' | 'REFUNDED';
      };

      await withTransaction(async (conn) => {
        const [rows] = await conn.query<RowDataPacket[]>(
          `SELECT * FROM orders WHERE id = ? FOR UPDATE`,
          [orderId]
        );
        if (rows.length === 0) {
          throw new HttpError(404, 'Không tìm thấy đơn hàng.');
        }

        const order = rows[0];
        if (order.order_status === 'CANCELLED') {
          throw new HttpError(400, 'Không thể cập nhật đơn hàng đã hủy.');
        }

        const nextOrderStatus = order_status ?? order.order_status;
        const nextPaymentStatus =
          payment_status ??
          (nextOrderStatus === 'COMPLETED' && order.payment_status === 'UNPAID'
            ? 'PAID'
            : order.payment_status);

        await conn.query(
          `UPDATE orders SET order_status = ?, payment_status = ? WHERE id = ?`,
          [nextOrderStatus, nextPaymentStatus, orderId]
        );

        if (
          order.payment_status !== 'PAID' &&
          nextPaymentStatus === 'PAID' &&
          order.customer_id
        ) {
          await earnPointsAndUpdateTierInTx(conn, {
            userId: Number(order.customer_id),
            spentAmount: Number(order.total_amount),
            orderId,
            description: `Tích điểm thanh toán đơn ${order.order_code}`,
          });
        }

        if (nextOrderStatus === 'CANCELLED' && order.order_status !== 'CANCELLED') {
          const [items] = await conn.query<RowDataPacket[]>(
            `SELECT variant_id, quantity FROM order_items WHERE order_id = ?`,
            [orderId]
          );
          for (const item of items) {
            await conn.query(
              `UPDATE product_variants SET available_qty = available_qty + ? WHERE id = ?`,
              [item.quantity, item.variant_id]
            );
            await recordInventoryTransaction(conn, {
              variantId: item.variant_id,
              transactionType: 'ADJUSTMENT',
              quantity: item.quantity,
              performedBy: req.user!.userId,
              note: `Hoàn tồn kho do hủy đơn ${order.order_code}`,
            });
          }

          if (order.customer_id && Number(order.points_redeemed) > 0) {
            await conn.query(
              `UPDATE loyalty_accounts SET points_balance = points_balance + ? WHERE user_id = ?`,
              [order.points_redeemed, order.customer_id]
            );
            await conn.query(
              `INSERT INTO point_transactions (user_id, order_id, type, points, description)
               VALUES (?, ?, 'EARN', ?, ?)`,
              [
                order.customer_id,
                orderId,
                order.points_redeemed,
                `Hoàn ${order.points_redeemed} điểm do hủy đơn ${order.order_code}`,
              ]
            );
          }

          await writeAuditLog(
            req.user!.userId,
            'CANCEL_ORDER',
            'orders',
            orderId,
            { order_status: order.order_status },
            { order_status: 'CANCELLED', payment_status: nextPaymentStatus },
            { conn, ipAddress: req.ip }
          );
        }
      });

      res.json({ message: 'Đã cập nhật trạng thái đơn hàng.' });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error('[ORDERS/STATUS]', err);
      res.status(500).json({ error: 'Không thể cập nhật đơn hàng.' });
    }
  }
);

export default router;
