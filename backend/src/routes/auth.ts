import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { pool, withTransaction } from '../config/db';
import { env } from '../config/env';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth';
import { HttpError } from '../utils/pricing';
import { parseSavedTryonPhotos } from '../utils/settings';

const router = Router();

async function getFullUserBundle(userId: number) {
  const [userRows] = await pool.query<RowDataPacket[]>(
    `SELECT u.id, u.full_name, u.email, u.phone, u.is_active, u.created_at,
            r.id AS role_id, r.code AS role, r.name AS role_name
     FROM users u
     JOIN roles r ON r.id = u.role_id
     WHERE u.id = ?
     LIMIT 1`,
    [userId]
  );
  if (userRows.length === 0) return null;

  const user = userRows[0];
  const [permRows] = await pool.query<RowDataPacket[]>(
    `SELECT p.code
     FROM role_permissions rp
     JOIN permissions p ON p.id = rp.permission_id
     WHERE rp.role_id = ?`,
    [user.role_id]
  );

  const [profileRows] = await pool.query<RowDataPacket[]>(
    `SELECT gender, height_cm, weight_kg, skin_undertone, body_shape, preferred_size, saved_tryon_photos, updated_at
     FROM customer_profiles WHERE user_id = ? LIMIT 1`,
    [userId]
  );

  const [loyaltyRows] = await pool.query<RowDataPacket[]>(
    `SELECT member_code, points_balance, total_spent, tier, updated_at
     FROM loyalty_accounts WHERE user_id = ? LIMIT 1`,
    [userId]
  );

  const profile = profileRows[0]
    ? {
        ...profileRows[0],
        saved_tryon_photos: parseSavedTryonPhotos(profileRows[0].saved_tryon_photos),
      }
    : null;

  return {
    ...user,
    permissions: permRows.map((p) => p.code),
    profile,
    loyalty: loyaltyRows[0] ?? null,
  };
}

router.post('/register', async (req, res: Response) => {
  try {
    const { full_name, email, phone, password } = req.body as {
      full_name?: string;
      email?: string;
      phone?: string;
      password?: string;
    };

    if (!full_name?.trim() || !email?.trim() || !phone?.trim() || !password) {
      res
        .status(400)
        .json({ error: 'Vui lòng điền đầy đủ họ tên, email, số điện thoại và mật khẩu.' });
      return;
    }

    if (password.length < 6) {
      res.status(400).json({ error: 'Mật khẩu phải có ít nhất 6 ký tự.' });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(password, 10);

    const userId = await withTransaction(async (conn) => {
      const [existing] = await conn.query<RowDataPacket[]>(
        `SELECT id FROM users WHERE email = ? LIMIT 1`,
        [normalizedEmail]
      );
      if (existing.length > 0) {
        throw new HttpError(409, 'Email này đã được đăng ký tài khoản Lạc Việt.');
      }

      const [roleRows] = await conn.query<RowDataPacket[]>(
        `SELECT id FROM roles WHERE code = 'CUSTOMER' LIMIT 1`
      );
      const roleId = roleRows[0]?.id ?? 9;

      const [insertUser] = await conn.query<ResultSetHeader>(
        `INSERT INTO users (role_id, full_name, email, phone, password_hash, is_active)
         VALUES (?, ?, ?, ?, ?, TRUE)`,
        [roleId, full_name.trim(), normalizedEmail, phone.trim(), passwordHash]
      );
      const newUserId = insertUser.insertId;

      await conn.query(
        `INSERT INTO customer_profiles (user_id, gender, preferred_size)
         VALUES (?, 'FEMALE', 'M')`,
        [newUserId]
      );

      const memberCode = `LV-${100000 + newUserId}`;
      await conn.query(
        `INSERT INTO loyalty_accounts (user_id, member_code, points_balance, total_spent, tier)
         VALUES (?, ?, 20, 0.00, 'BRONZE')`,
        [newUserId, memberCode]
      );

      await conn.query(
        `INSERT INTO point_transactions (user_id, type, points, description)
         VALUES (?, 'EARN', 20, 'Quà chào mừng thành viên mới Lạc Việt')`,
        [newUserId]
      );

      return newUserId;
    });

    const userBundle = await getFullUserBundle(userId);
    const token = jwt.sign(
      { userId, email: normalizedEmail, role: 'CUSTOMER' },
      env.jwtSecret,
      { expiresIn: '7d' }
    );

    res.status(201).json({ token, user: userBundle });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    console.error('[AUTH/REGISTER]', err);
    res.status(500).json({ error: 'Không thể đăng ký tài khoản lúc này.' });
  }
});

router.post('/login', async (req, res: Response) => {
  try {
    const { email, password } = req.body as { email?: string; password?: string };
    if (!email?.trim() || !password) {
      res.status(400).json({ error: 'Vui lòng nhập email và mật khẩu.' });
      return;
    }

    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT u.id, u.email, u.password_hash, u.is_active, r.code AS role
       FROM users u
       JOIN roles r ON r.id = u.role_id
       WHERE u.email = ?
       LIMIT 1`,
      [email.trim().toLowerCase()]
    );

    if (rows.length === 0) {
      res.status(401).json({ error: 'Email hoặc mật khẩu không chính xác.' });
      return;
    }

    const found = rows[0];
    if (!found.is_active) {
      res.status(403).json({ error: 'Tài khoản này hiện đang bị khóa. Liên hệ Admin để mở lại.' });
      return;
    }

    const match = await bcrypt.compare(password, found.password_hash);
    if (!match) {
      res.status(401).json({ error: 'Email hoặc mật khẩu không chính xác.' });
      return;
    }

    const userBundle = await getFullUserBundle(found.id);
    const token = jwt.sign(
      { userId: found.id, email: found.email, role: found.role },
      env.jwtSecret,
      { expiresIn: '7d' }
    );

    res.json({ token, user: userBundle });
  } catch (err) {
    console.error('[AUTH/LOGIN]', err);
    res.status(500).json({ error: 'Lỗi đăng nhập hệ thống.' });
  }
});

router.get('/me', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userBundle = await getFullUserBundle(req.user!.userId);
    if (!userBundle) {
      res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
      return;
    }
    res.json({ user: userBundle });
  } catch (err) {
    console.error('[AUTH/ME]', err);
    res.status(500).json({ error: 'Không thể tải thông tin tài khoản.' });
  }
});

router.put('/profile', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.userId;
    const {
      full_name,
      phone,
      gender,
      height_cm,
      weight_kg,
      skin_undertone,
      body_shape,
      preferred_size,
      saved_tryon_photos,
    } = req.body;

    const hasPhotosPayload = saved_tryon_photos !== undefined;
    const normalizedPhotos = hasPhotosPayload
      ? parseSavedTryonPhotos(saved_tryon_photos)
      : null;

    await withTransaction(async (conn) => {
      if (full_name || phone) {
        await conn.query(
          `UPDATE users
           SET full_name = COALESCE(?, full_name),
               phone = COALESCE(?, phone)
           WHERE id = ?`,
          [full_name?.trim() || null, phone?.trim() || null, userId]
        );
      }

      await conn.query(
        `INSERT INTO customer_profiles
          (user_id, gender, height_cm, weight_kg, skin_undertone, body_shape, preferred_size, saved_tryon_photos)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           gender = COALESCE(VALUES(gender), gender),
           height_cm = COALESCE(VALUES(height_cm), height_cm),
           weight_kg = COALESCE(VALUES(weight_kg), weight_kg),
           skin_undertone = COALESCE(VALUES(skin_undertone), skin_undertone),
           body_shape = COALESCE(VALUES(body_shape), body_shape),
           preferred_size = COALESCE(VALUES(preferred_size), preferred_size),
           saved_tryon_photos = CASE
             WHEN ? = 1 THEN VALUES(saved_tryon_photos)
             ELSE saved_tryon_photos
           END`,
        [
          userId,
          gender || null,
          height_cm ?? null,
          weight_kg ?? null,
          skin_undertone || null,
          body_shape || null,
          preferred_size || null,
          hasPhotosPayload ? JSON.stringify(normalizedPhotos) : null,
          hasPhotosPayload ? 1 : 0,
        ]
      );
    });

    const userBundle = await getFullUserBundle(userId);
    res.json({ user: userBundle });
  } catch (err) {
    console.error('[AUTH/PROFILE]', err);
    res.status(500).json({ error: 'Không thể cập nhật hồ sơ khách hàng.' });
  }
});

export default router;
