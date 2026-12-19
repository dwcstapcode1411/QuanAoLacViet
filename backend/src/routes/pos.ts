import { Router, Request, Response } from 'express';
import { RowDataPacket } from 'mysql2/promise';
import { pool } from '../config/db';
import { requireRole } from '../middleware/auth';

const router = Router();

router.get(
  '/scan/:token',
  requireRole(
    'ADMIN',
    'SHOP_MANAGER',
    'SALES_STAFF',
    'WAREHOUSE_STAFF',
    'INVENTORY_MANAGER',
    'CS_STAFF'
  ),
  async (req: Request, res: Response) => {
    try {
      const token = decodeURIComponent(String(req.params.token ?? '')).trim();
      if (!token) {
        res.status(400).json({ error: 'Vui lòng nhập hoặc quét mã QR / SKU / Mã thẻ.' });
        return;
      }

      const [variantRows] = await pool.query<RowDataPacket[]>(
        `SELECT pv.*, p.name AS product_name, p.sku_prefix, p.listing_type,
                p.base_price, p.rental_price_per_day, p.deposit_amount,
                p.material, p.image_url, c.name AS category_name
         FROM product_variants pv
         JOIN products p ON p.id = pv.product_id
         JOIN categories c ON c.id = p.category_id
         WHERE pv.qr_token = ? OR pv.sku = ?
         LIMIT 1`,
        [token, token.toUpperCase()]
      );

      if (variantRows.length > 0) {
        res.json({
          scan_type: 'VARIANT',
          variant: variantRows[0],
        });
        return;
      }

      const [memberRows] = await pool.query<RowDataPacket[]>(
        `SELECT la.*, u.id, u.full_name, u.email, u.phone,
                cp.gender, cp.height_cm, cp.weight_kg, cp.skin_undertone, cp.body_shape, cp.preferred_size
         FROM loyalty_accounts la
         JOIN users u ON u.id = la.user_id
         LEFT JOIN customer_profiles cp ON cp.user_id = u.id
         WHERE la.member_code = ? OR u.phone = ?
         LIMIT 1`,
        [token.toUpperCase(), token]
      );

      if (memberRows.length > 0) {
        const member = memberRows[0];
        const [activeRentals] = await pool.query<RowDataPacket[]>(
          `SELECT id, rental_code, start_date, end_date, total_rental_fee, total_deposit, status
           FROM rentals
           WHERE customer_id = ? AND status IN ('BOOKED', 'SHIPPING', 'ACTIVE', 'OVERDUE')
           ORDER BY created_at DESC`,
          [member.id]
        );
        const [tickets] = await pool.query<RowDataPacket[]>(
          `SELECT *
           FROM cs_tickets
           WHERE customer_phone = ? AND status IN ('OPEN', 'IN_PROGRESS')
           ORDER BY created_at DESC`,
          [member.phone]
        );

        res.json({
          scan_type: 'MEMBER',
          member,
          active_rentals: activeRentals,
          active_tickets: tickets,
        });
        return;
      }

      res.status(404).json({
        error: `Không tìm thấy sản phẩm (QR/SKU) hoặc thẻ thành viên ứng với mã "${token}".`,
      });
    } catch (err) {
      console.error('[POS/SCAN]', err);
      res.status(500).json({ error: 'Lỗi tra cứu mã QR.' });
    }
  }
);

router.get(
  '/customers/search',
  requireRole('ADMIN', 'SHOP_MANAGER', 'SALES_STAFF', 'CS_STAFF'),
  async (req: Request, res: Response) => {
    try {
      const q = ((req.query.q as string) || '').trim();
      const like = `%${q}%`;
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT u.id, u.full_name, u.email, u.phone,
                la.member_code, la.points_balance, la.total_spent, la.tier,
                cp.preferred_size, cp.skin_undertone, cp.body_shape
         FROM users u
         JOIN roles r ON r.id = u.role_id
         LEFT JOIN loyalty_accounts la ON la.user_id = u.id
         LEFT JOIN customer_profiles cp ON cp.user_id = u.id
         WHERE r.code = 'CUSTOMER'
           AND (? = '' OR u.full_name LIKE ? OR u.phone LIKE ? OR u.email LIKE ? OR la.member_code LIKE ?)
         ORDER BY u.id DESC
         LIMIT 20`,
        [q, like, like, like, like]
      );
      res.json({ customers: rows });
    } catch (err) {
      console.error('[POS/CUSTOMERS_SEARCH]', err);
      res.status(500).json({ error: 'Không thể tìm kiếm khách hàng.' });
    }
  }
);

export default router;
