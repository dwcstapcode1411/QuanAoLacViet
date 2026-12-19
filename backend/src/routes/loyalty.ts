import { Router, Request, Response } from 'express';
import { RowDataPacket } from 'mysql2/promise';
import { pool } from '../config/db';
import { AuthenticatedRequest, requireAuth, requireRole } from '../middleware/auth';
import { getSystemConfig, parseSavedTryonPhotos } from '../utils/settings';

const router = Router();

router.get('/config', async (_req: Request, res: Response) => {
  try {
    const config = await getSystemConfig();
    res.json({ config });
  } catch (err) {
    console.error('[LOYALTY/CONFIG]', err);
    res.status(500).json({ error: 'Không thể tải quy tắc điểm thưởng.' });
  }
});

router.get(
  '/lookup',
  requireRole([
    'ADMIN',
    'SHOP_MANAGER',
    'SALES_STAFF',
    'CS_STAFF',
    'ACCOUNTANT',
  ]),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const phone = ((req.query.phone as string) || '').trim();
      const memberCode = ((req.query.member_code as string) || '').trim().toUpperCase();
      const q = ((req.query.q as string) || '').trim();

      if (!phone && !memberCode && !q) {
        res.status(400).json({ error: 'Vui lòng cung cấp phone, member_code hoặc q để tra cứu.' });
        return;
      }

      const [userRows] = await pool.query<RowDataPacket[]>(
        `SELECT u.id, u.full_name, u.email, u.phone, u.created_at,
                la.member_code, la.points_balance, la.total_spent, la.tier, la.updated_at AS loyalty_updated_at,
                cp.gender, cp.height_cm, cp.weight_kg, cp.skin_undertone, cp.body_shape, cp.preferred_size
         FROM users u
         LEFT JOIN loyalty_accounts la ON la.user_id = u.id
         LEFT JOIN customer_profiles cp ON cp.user_id = u.id
         WHERE (? != '' AND u.phone = ?)
            OR (? != '' AND la.member_code = ?)
            OR (? != '' AND (u.phone LIKE ? OR la.member_code = ? OR u.full_name LIKE ?))
         LIMIT 1`,
        [phone, phone, memberCode, memberCode, q, `%${q}%`, q.toUpperCase(), `%${q}%`]
      );

      if (userRows.length === 0) {
        res.status(404).json({ error: 'Không tìm thấy thông tin thẻ thành viên / khách hàng.' });
        return;
      }

      const customer = userRows[0];
      const [transactions] = await pool.query<RowDataPacket[]>(
        `SELECT pt.*, o.order_code, r.rental_code
         FROM point_transactions pt
         LEFT JOIN orders o ON o.id = pt.order_id
         LEFT JOIN rentals r ON r.id = pt.rental_id
         WHERE pt.user_id = ?
         ORDER BY pt.created_at DESC, pt.id DESC
         LIMIT 30`,
        [customer.id]
      );

      res.json({
        customer: {
          id: customer.id,
          full_name: customer.full_name,
          email: customer.email,
          phone: customer.phone,
        },
        loyalty: customer.member_code
          ? {
              member_code: customer.member_code,
              points_balance: customer.points_balance,
              total_spent: customer.total_spent,
              tier: customer.tier,
              updated_at: customer.loyalty_updated_at,
            }
          : null,
        profile: {
          gender: customer.gender,
          height_cm: customer.height_cm,
          weight_kg: customer.weight_kg,
          skin_undertone: customer.skin_undertone,
          body_shape: customer.body_shape,
          preferred_size: customer.preferred_size,
        },
        transactions,
      });
    } catch (err) {
      console.error('[LOYALTY/LOOKUP]', err);
      res.status(500).json({ error: 'Không thể tra cứu thông tin thành viên.' });
    }
  }
);

router.get('/me', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.userId;
    const cfg = await getSystemConfig();

    const [accountRows] = await pool.query<RowDataPacket[]>(
      `SELECT l.user_id, l.member_code, l.points_balance, l.total_spent, l.tier, l.updated_at,
              u.full_name, u.email, u.phone
       FROM loyalty_accounts l
       JOIN users u ON u.id = l.user_id
       WHERE l.user_id = ?
       LIMIT 1`,
      [userId]
    );

    const [profileRows] = await pool.query<RowDataPacket[]>(
      `SELECT gender, height_cm, weight_kg, skin_undertone, body_shape, preferred_size, saved_tryon_photos, updated_at
       FROM customer_profiles
       WHERE user_id = ?
       LIMIT 1`,
      [userId]
    );

    const profile = profileRows[0]
      ? {
          ...profileRows[0],
          saved_tryon_photos: parseSavedTryonPhotos(profileRows[0].saved_tryon_photos),
        }
      : null;

    const [transactions] = await pool.query<RowDataPacket[]>(
      `SELECT pt.*, o.order_code, r.rental_code
       FROM point_transactions pt
       LEFT JOIN orders o ON o.id = pt.order_id
       LEFT JOIN rentals r ON r.id = pt.rental_id
       WHERE pt.user_id = ?
       ORDER BY pt.created_at DESC, pt.id DESC
       LIMIT 50`,
      [userId]
    );

    const account = accountRows[0] ?? null;
    const totalSpent = Number(account?.total_spent || 0);
    let nextTier: string | null = null;
    let remainingToNextTier = 0;

    if (account?.tier === 'BRONZE') {
      nextTier = 'SILVER';
      remainingToNextTier = Math.max(0, cfg.loyalty_silver_threshold - totalSpent);
    } else if (account?.tier === 'SILVER') {
      nextTier = 'GOLD';
      remainingToNextTier = Math.max(0, cfg.loyalty_gold_threshold - totalSpent);
    }

    res.json({
      account,
      profile,
      saved_tryon_photos: profile?.saved_tryon_photos ?? [],
      transactions,
      rules: {
        earn_step_vnd: cfg.loyalty_earn_rate_vnd,
        redeem_value_vnd: cfg.loyalty_point_value_vnd,
        silver_threshold: cfg.loyalty_silver_threshold,
        gold_threshold: cfg.loyalty_gold_threshold,
        multipliers: { BRONZE: 1.0, SILVER: 1.2, GOLD: 1.5 },
        next_tier: nextTier,
        remaining_to_next_tier: remainingToNextTier,
      },
    });
  } catch (err) {
    console.error('[LOYALTY/ME]', err);
    res.status(500).json({ error: 'Không thể tải thông tin thẻ thành viên.' });
  }
});

export default router;
