import { Router, Response } from 'express';
import { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { pool } from '../config/db';
import { AuthenticatedRequest, optionalAuth, requireRole } from '../middleware/auth';
import { generateBusinessCode } from '../utils/pricing';
import { getSystemConfig } from '../utils/settings';

const router = Router();

router.get('/tickets', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user;
    const { status, category } = req.query as { status?: string; category?: string };

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (status && status !== 'ALL') {
      conditions.push('ct.status = ?');
      params.push(status);
    }
    if (category && category !== 'ALL') {
      conditions.push('ct.category = ?');
      params.push(category);
    }

    if (!user || user.role === 'CUSTOMER') {
      if (!user) {
        const phone = req.query.phone as string | undefined;
        if (!phone?.trim()) {
          res.json({ tickets: [] });
          return;
        }
        conditions.push('ct.customer_phone = ?');
        params.push(phone.trim());
      } else {
        const [uRows] = await pool.query<RowDataPacket[]>(
          `SELECT phone FROM users WHERE id = ? LIMIT 1`,
          [user.userId]
        );
        const userPhone = uRows[0]?.phone;
        if (!userPhone) {
          res.json({ tickets: [] });
          return;
        }
        conditions.push('ct.customer_phone = ?');
        params.push(userPhone);
      }
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT ct.*, u.full_name AS assigned_to_name
       FROM cs_tickets ct
       LEFT JOIN users u ON u.id = ct.assigned_to
       ${where}
       ORDER BY FIELD(ct.status, 'OPEN', 'IN_PROGRESS', 'RESOLVED'), ct.created_at DESC`,
      params
    );

    res.json({ tickets: rows });
  } catch (err) {
    console.error('[CS/LIST]', err);
    res.status(500).json({ error: 'Không thể tải danh sách phiếu CSKH.' });
  }
});

router.get(
  '/overdue-rentals',
  requireRole(['CS_STAFF', 'SALES_STAFF', 'SHOP_MANAGER', 'ADMIN']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const cfg = await getSystemConfig();
      const upcomingDays = Math.max(0, Number(req.query.days ?? 2));

      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT r.*,
                DATEDIFF(CURDATE(), r.end_date) AS days_past_due,
                la.member_code, la.tier
         FROM rentals r
         LEFT JOIN loyalty_accounts la ON la.user_id = r.customer_id
         WHERE r.status IN ('OVERDUE', 'ACTIVE', 'SHIPPING')
           AND r.end_date <= DATE_ADD(CURDATE(), INTERVAL ? DAY)
         ORDER BY r.end_date ASC, r.id ASC`,
        [upcomingDays]
      );

      const enriched = rows.map((r) => {
        const daysPastDue = Number(r.days_past_due || 0);
        const isOverdue = daysPastDue > 0 || r.status === 'OVERDUE';
        const estimatedPenalty =
          daysPastDue > 0
            ? daysPastDue * cfg.rental_late_penalty_per_day
            : Number(r.penalty_fee || 0);
        return {
          ...r,
          is_overdue: isOverdue,
          days_past_due: daysPastDue,
          estimated_penalty: estimatedPenalty,
          reminder_priority: isOverdue ? 'URGENT_OVERDUE' : 'DUE_SOON',
        };
      });

      res.json({
        late_penalty_per_day: cfg.rental_late_penalty_per_day,
        rentals: enriched,
      });
    } catch (err) {
      console.error('[CS/OVERDUE_RENTALS]', err);
      res.status(500).json({ error: 'Không thể tải danh sách đơn thuê sắp đến hạn / quá hạn.' });
    }
  }
);

router.post('/tickets', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { customer_name, customer_phone, reference_code, category, notes } = req.body as {
      customer_name?: string;
      customer_phone?: string;
      reference_code?: string;
      category?: 'FITTING_BOOKING' | 'RETURN_REMINDER' | 'COMPLAINT' | 'CONSULTATION';
      notes?: string;
    };

    if (!customer_name?.trim() || !customer_phone?.trim() || !category) {
      res
        .status(400)
        .json({ error: 'Vui lòng điền họ tên, số điện thoại và phân loại yêu cầu.' });
      return;
    }

    const ticketCode = generateBusinessCode('LV-CS');
    const [ins] = await pool.query<ResultSetHeader>(
      `INSERT INTO cs_tickets
        (ticket_code, customer_name, customer_phone, reference_code, category, status, assigned_to, notes)
       VALUES (?, ?, ?, ?, ?, 'OPEN', ?, ?)`,
      [
        ticketCode,
        customer_name.trim(),
        customer_phone.trim(),
        reference_code?.trim() || null,
        category,
        req.user && req.user.role === 'CS_STAFF' ? req.user.userId : null,
        notes?.trim() || null,
      ]
    );

    res.status(201).json({
      id: ins.insertId,
      ticket_code: ticketCode,
      message: `Đã tiếp nhận yêu cầu (${ticketCode}). Bộ phận CSKH Lạc Việt sẽ liên hệ ngay!`,
    });
  } catch (err) {
    console.error('[CS/CREATE]', err);
    res.status(500).json({ error: 'Không thể tạo phiếu CSKH.' });
  }
});

router.patch(
  '/tickets/:id',
  requireRole(['ADMIN', 'SHOP_MANAGER', 'CS_STAFF', 'SALES_STAFF']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const { status, notes, assign_to_me } = req.body as {
        status?: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';
        notes?: string;
        assign_to_me?: boolean;
      };

      await pool.query(
        `UPDATE cs_tickets
         SET status = COALESCE(?, status),
             notes = COALESCE(?, notes),
             assigned_to = CASE WHEN ? THEN ? ELSE assigned_to END
         WHERE id = ?`,
        [status ?? null, notes ?? null, Boolean(assign_to_me), req.user!.userId, id]
      );

      res.json({ message: 'Đã cập nhật phiếu CSKH.' });
    } catch (err) {
      console.error('[CS/UPDATE]', err);
      res.status(500).json({ error: 'Không thể cập nhật phiếu CSKH.' });
    }
  }
);

export default router;
