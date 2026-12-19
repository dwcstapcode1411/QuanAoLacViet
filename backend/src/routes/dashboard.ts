import { Router, Response } from 'express';
import { RowDataPacket } from 'mysql2/promise';
import { pool } from '../config/db';
import { AuthenticatedRequest, requireRole } from '../middleware/auth';

const router = Router();

router.get(
  '/owner-stats',
  requireRole(['SHOP_MANAGER', 'ADMIN']),
  async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const [[salesByChannel]] = await pool.query<RowDataPacket[]>(
        `SELECT
           COALESCE(SUM(CASE WHEN channel = 'ONLINE_WEB' AND order_status != 'CANCELLED' THEN total_amount ELSE 0 END), 0) AS online_web_revenue,
           COALESCE(SUM(CASE WHEN channel = 'POS_OFFLINE' AND order_status != 'CANCELLED' THEN total_amount ELSE 0 END), 0) AS pos_offline_revenue,
           COALESCE(SUM(CASE WHEN payment_status = 'PAID' AND order_status != 'CANCELLED' THEN total_amount ELSE 0 END), 0) AS paid_sales_revenue,
           COUNT(CASE WHEN channel = 'ONLINE_WEB' AND order_status != 'CANCELLED' THEN 1 END) AS online_order_count,
           COUNT(CASE WHEN channel = 'POS_OFFLINE' AND order_status != 'CANCELLED' THEN 1 END) AS pos_order_count,
           COUNT(CASE WHEN order_status = 'PENDING' THEN 1 END) AS pending_orders
         FROM orders`
      );

      const [[rentalSummary]] = await pool.query<RowDataPacket[]>(
        `SELECT
           COALESCE(SUM(CASE WHEN status != 'CANCELLED' THEN total_rental_fee + penalty_fee ELSE 0 END), 0) AS rental_total_revenue,
           COALESCE(SUM(CASE WHEN status != 'CANCELLED' THEN total_rental_fee ELSE 0 END), 0) AS rental_fee_revenue,
           COALESCE(SUM(CASE WHEN status != 'CANCELLED' THEN penalty_fee ELSE 0 END), 0) AS rental_penalty_revenue,
           COALESCE(SUM(CASE WHEN deposit_status = 'HELD' AND status != 'CANCELLED' THEN total_deposit ELSE 0 END), 0) AS held_deposits,
           COUNT(CASE WHEN status != 'CANCELLED' THEN 1 END) AS rental_count,
           COUNT(CASE WHEN status IN ('ACTIVE', 'SHIPPING') THEN 1 END) AS active_rentals,
           COUNT(CASE WHEN status = 'OVERDUE' THEN 1 END) AS overdue_rentals
         FROM rentals`
      );

      const [[inventory]] = await pool.query<RowDataPacket[]>(
        `SELECT
           COALESCE(SUM(available_qty), 0) AS total_available,
           COALESCE(SUM(rented_qty), 0) AS total_rented,
           COALESCE(SUM(laundry_qty), 0) AS total_laundry,
           COUNT(CASE WHEN available_qty <= min_stock_alert THEN 1 END) AS low_stock_alerts
         FROM product_variants`
      );

      const [topProducts] = await pool.query<RowDataPacket[]>(
        `SELECT p.id, p.sku_prefix, p.name, p.listing_type,
                COALESCE(SUM(oi.quantity), 0) AS sold_qty,
                COALESCE((SELECT SUM(ri.quantity)
                          FROM rental_items ri
                          JOIN product_variants pv2 ON pv2.id = ri.variant_id
                          WHERE pv2.product_id = p.id), 0) AS rented_times
         FROM products p
         LEFT JOIN product_variants pv ON pv.product_id = p.id
         LEFT JOIN order_items oi ON oi.variant_id = pv.id
         GROUP BY p.id
         ORDER BY (sold_qty + rented_times) DESC, p.id ASC
         LIMIT 5`
      );

      const [loyaltyTiers] = await pool.query<RowDataPacket[]>(
        `SELECT tier, COUNT(*) AS member_count, COALESCE(SUM(points_balance), 0) AS total_points
         FROM loyalty_accounts
         GROUP BY tier`
      );

      const onlineRev = Number(salesByChannel.online_web_revenue || 0);
      const posRev = Number(salesByChannel.pos_offline_revenue || 0);
      const rentalRev = Number(rentalSummary.rental_total_revenue || 0);

      res.json({
        revenue_streams: {
          online_web_revenue: onlineRev,
          pos_offline_revenue: posRev,
          rental_revenue: rentalRev,
          total_gross_revenue: onlineRev + posRev + rentalRev,
          paid_sales_revenue: Number(salesByChannel.paid_sales_revenue || 0),
        },
        orders: salesByChannel,
        rentals: rentalSummary,
        inventory,
        top_products: topProducts,
        loyalty_tiers: loyaltyTiers,
      });
    } catch (err) {
      console.error('[DASHBOARD/OWNER_STATS]', err);
      res.status(500).json({ error: 'Không thể tải thống kê Chủ shop.' });
    }
  }
);

export default router;
