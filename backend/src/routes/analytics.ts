import { Router, Request, Response } from 'express';
import { RowDataPacket } from 'mysql2/promise';
import { pool } from '../config/db';
import { requireRole } from '../middleware/auth';

const router = Router();

router.get(
  '/overview',
  requireRole(
    'ADMIN',
    'SHOP_MANAGER',
    'INVENTORY_MANAGER',
    'WAREHOUSE_STAFF',
    'SALES_STAFF',
    'ACCOUNTANT',
    'CS_STAFF'
  ),
  async (_req: Request, res: Response) => {
    try {
      const [[orderStats]] = await pool.query<RowDataPacket[]>(
        `SELECT
           COUNT(*) AS total_orders,
           COALESCE(SUM(CASE WHEN order_status != 'CANCELLED' AND payment_status = 'PAID' THEN total_amount ELSE 0 END), 0) AS completed_revenue,
           COALESCE(SUM(CASE WHEN order_status != 'CANCELLED' AND payment_status = 'PAID' AND channel = 'ONLINE_WEB' THEN total_amount ELSE 0 END), 0) AS online_revenue,
           COALESCE(SUM(CASE WHEN order_status != 'CANCELLED' AND payment_status = 'PAID' AND channel = 'POS_OFFLINE' THEN total_amount ELSE 0 END), 0) AS pos_revenue,
           COUNT(CASE WHEN order_status = 'PENDING' THEN 1 END) AS pending_orders,
           COUNT(CASE WHEN order_status = 'PACKING' THEN 1 END) AS packing_orders,
           COUNT(CASE WHEN order_status = 'SHIPPING' THEN 1 END) AS shipping_orders
         FROM orders`
      );

      const [[rentalStats]] = await pool.query<RowDataPacket[]>(
        `SELECT
           COUNT(*) AS total_rentals,
           COALESCE(SUM(CASE WHEN status != 'CANCELLED' THEN total_rental_fee + penalty_fee ELSE 0 END), 0) AS rental_revenue,
           COALESCE(SUM(CASE WHEN deposit_status = 'HELD' THEN total_deposit ELSE 0 END), 0) AS held_deposits,
           COALESCE(SUM(CASE WHEN deposit_status = 'REFUNDED' THEN total_deposit ELSE 0 END), 0) AS refunded_deposits,
           COUNT(CASE WHEN status = 'BOOKED' THEN 1 END) AS booked_count,
           COUNT(CASE WHEN status IN ('ACTIVE', 'SHIPPING') THEN 1 END) AS active_count,
           COUNT(CASE WHEN status = 'OVERDUE' THEN 1 END) AS overdue_count,
           COUNT(CASE WHEN status = 'RETURNED' THEN 1 END) AS returned_count
         FROM rentals`
      );

      const [[inventoryStats]] = await pool.query<RowDataPacket[]>(
        `SELECT
           COUNT(*) AS total_variants,
           COALESCE(SUM(available_qty), 0) AS total_available,
           COALESCE(SUM(rented_qty), 0) AS total_rented,
           COALESCE(SUM(laundry_qty), 0) AS total_laundry,
           COUNT(CASE WHEN available_qty <= min_stock_alert THEN 1 END) AS low_stock_count
         FROM product_variants`
      );

      const [[financeStats]] = await pool.query<RowDataPacket[]>(
        `SELECT
           (SELECT COUNT(*) FROM pos_shifts WHERE closed_at IS NOT NULL AND is_reconciled = FALSE) AS unreconciled_shifts,
           (SELECT COUNT(*) FROM pos_shifts WHERE closed_at IS NULL) AS open_shifts,
           (SELECT COALESCE(SUM(cod_amount), 0) FROM shipments WHERE status = 'DELIVERED' AND is_cod_collected = FALSE) AS uncollected_cod_amount,
           (SELECT COALESCE(SUM(cod_amount), 0) FROM shipments WHERE is_cod_collected = TRUE) AS collected_cod_amount`
      );

      const [[csStats]] = await pool.query<RowDataPacket[]>(
        `SELECT
           COUNT(CASE WHEN status = 'OPEN' THEN 1 END) AS open_tickets,
           COUNT(CASE WHEN status = 'IN_PROGRESS' THEN 1 END) AS in_progress_tickets,
           COUNT(CASE WHEN category = 'FITTING_BOOKING' AND status != 'RESOLVED' THEN 1 END) AS pending_fittings
         FROM cs_tickets`
      );

      const [laundryQueue] = await pool.query<RowDataPacket[]>(
        `SELECT pv.id, pv.sku, pv.color, pv.size, pv.laundry_qty, pv.available_qty, pv.rented_qty,
                pv.qr_token, p.name AS product_name
         FROM product_variants pv
         JOIN products p ON p.id = pv.product_id
         WHERE pv.laundry_qty > 0
         ORDER BY pv.laundry_qty DESC, pv.id ASC`
      );

      const [lowStockAlerts] = await pool.query<RowDataPacket[]>(
        `SELECT pv.id, pv.sku, pv.color, pv.size, pv.available_qty, pv.min_stock_alert,
                pv.rented_qty, pv.laundry_qty, p.name AS product_name
         FROM product_variants pv
         JOIN products p ON p.id = pv.product_id
         WHERE pv.available_qty <= pv.min_stock_alert
         ORDER BY pv.available_qty ASC, pv.id ASC`
      );

      const [loyaltyTiers] = await pool.query<RowDataPacket[]>(
        `SELECT tier, COUNT(*) AS member_count, COALESCE(SUM(points_balance), 0) AS total_points
         FROM loyalty_accounts
         GROUP BY tier`
      );

      res.json({
        orders: orderStats,
        rentals: rentalStats,
        inventory: inventoryStats,
        finance: financeStats,
        cs: csStats,
        laundry_queue: laundryQueue,
        low_stock_alerts: lowStockAlerts,
        loyalty_tiers: loyaltyTiers,
      });
    } catch (err) {
      console.error('[ANALYTICS/OVERVIEW]', err);
      res.status(500).json({ error: 'Không thể tải báo cáo tổng quan.' });
    }
  }
);

export default router;
