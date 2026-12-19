import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { pool, withTransaction } from '../config/db';
import { AuthenticatedRequest, requireRole } from '../middleware/auth';
import { HttpError } from '../utils/pricing';
import { getSystemConfig, writeAuditLog } from '../utils/settings';

const router = Router();

const BACKUP_TABLES = [
  'roles',
  'permissions',
  'role_permissions',
  'users',
  'system_settings',
  'audit_logs',
  'customer_profiles',
  'loyalty_accounts',
  'point_transactions',
  'promotions',
  'categories',
  'products',
  'product_variants',
  'inventory_transactions',
  'pos_shifts',
  'orders',
  'order_items',
  'rentals',
  'rental_items',
  'shipments',
  'cs_tickets',
  'ai_analysis_logs',
] as const;

router.get(
  '/settings',
  requireRole(['ADMIN']),
  async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT s.*, u.full_name AS updated_by_name
         FROM system_settings s
         LEFT JOIN users u ON u.id = s.updated_by
         ORDER BY s.setting_key ASC`
      );
      const config = await getSystemConfig();
      res.json({ settings: rows, config });
    } catch (err) {
      console.error('[ADMIN/SETTINGS_GET]', err);
      res.status(500).json({ error: 'Không thể tải tham số hệ thống.' });
    }
  }
);

router.put(
  '/settings',
  requireRole(['ADMIN']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const updates = req.body as Record<string, string | number>;
      if (!updates || typeof updates !== 'object') {
        res.status(400).json({ error: 'Dữ liệu cập nhật không hợp lệ.' });
        return;
      }

      await withTransaction(async (conn) => {
        for (const [key, rawVal] of Object.entries(updates)) {
          const val = String(rawVal).trim();
          if (!key || !val) continue;

          const [existing] = await conn.query<RowDataPacket[]>(
            `SELECT setting_value FROM system_settings WHERE setting_key = ? LIMIT 1`,
            [key]
          );
          if (existing.length === 0) continue;

          const oldVal = existing[0].setting_value;
          if (oldVal === val) continue;

          await conn.query(
            `UPDATE system_settings SET setting_value = ?, updated_by = ? WHERE setting_key = ?`,
            [val, req.user!.userId, key]
          );

          await writeAuditLog(
            req.user!.userId,
            'UPDATE_SYSTEM_SETTING',
            'system_settings',
            key,
            { setting_value: oldVal },
            { setting_value: val },
            { conn, ipAddress: req.ip }
          );
        }
      });

      const config = await getSystemConfig();
      res.json({ message: 'Đã lưu cấu hình hệ thống & ghi nhật ký kiểm toán.', config });
    } catch (err) {
      console.error('[ADMIN/SETTINGS_PUT]', err);
      res.status(500).json({ error: 'Không thể cập nhật tham số hệ thống.' });
    }
  }
);

router.get(
  '/roles',
  requireRole(['ADMIN']),
  async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const [roles] = await pool.query<RowDataPacket[]>(
        `SELECT r.*, COUNT(u.id) AS user_count
         FROM roles r
         LEFT JOIN users u ON u.role_id = r.id
         GROUP BY r.id
         ORDER BY r.id ASC`
      );
      const [perms] = await pool.query<RowDataPacket[]>(
        `SELECT rp.role_id, p.code, p.module_name, p.description
         FROM role_permissions rp
         JOIN permissions p ON p.id = rp.permission_id
         ORDER BY p.id ASC`
      );

      const permMap = new Map<number, RowDataPacket[]>();
      for (const p of perms) {
        const list = permMap.get(p.role_id) ?? [];
        list.push(p);
        permMap.set(p.role_id, list);
      }

      res.json({
        roles: roles.map((r) => ({
          ...r,
          permissions: permMap.get(r.id) ?? [],
        })),
      });
    } catch (err) {
      console.error('[ADMIN/ROLES]', err);
      res.status(500).json({ error: 'Không thể tải danh sách vai trò.' });
    }
  }
);

router.get(
  '/users',
  requireRole(['ADMIN']),
  async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT u.id, u.role_id, u.full_name, u.email, u.phone, u.is_active, u.created_at,
                r.code AS role_code, r.name AS role_name,
                la.member_code, la.tier, la.points_balance
         FROM users u
         JOIN roles r ON r.id = u.role_id
         LEFT JOIN loyalty_accounts la ON la.user_id = u.id
         ORDER BY u.id ASC`
      );
      res.json({ users: rows });
    } catch (err) {
      console.error('[ADMIN/USERS]', err);
      res.status(500).json({ error: 'Không thể tải danh sách người dùng.' });
    }
  }
);

router.post(
  '/users',
  requireRole(['ADMIN']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { role_code, full_name, email, phone, password } = req.body as {
        role_code?: string;
        full_name?: string;
        email?: string;
        phone?: string;
        password?: string;
      };

      if (!role_code || !full_name?.trim() || !email?.trim() || !phone?.trim()) {
        res.status(400).json({ error: 'Thiếu thông tin tài khoản bắt buộc.' });
        return;
      }
      if (!password || password.trim().length < 6) {
        res.status(400).json({ error: 'Mật khẩu khởi tạo phải có ít nhất 6 ký tự.' });
        return;
      }

      const passwordHash = await bcrypt.hash(password.trim(), 10);
      const normalizedEmail = email.trim().toLowerCase();

      const userId = await withTransaction(async (conn) => {
        const [dup] = await conn.query<RowDataPacket[]>(
          `SELECT id FROM users WHERE email = ? LIMIT 1`,
          [normalizedEmail]
        );
        if (dup.length > 0) {
          throw new HttpError(409, 'Email này đã tồn tại trên hệ thống.');
        }

        const [rRows] = await conn.query<RowDataPacket[]>(
          `SELECT id FROM roles WHERE code = ? LIMIT 1`,
          [role_code]
        );
        if (rRows.length === 0) {
          throw new HttpError(400, `Vai trò "${role_code}" không hợp lệ.`);
        }
        const roleId = rRows[0].id;

        const [ins] = await conn.query<ResultSetHeader>(
          `INSERT INTO users (role_id, full_name, email, phone, password_hash, is_active)
           VALUES (?, ?, ?, ?, ?, TRUE)`,
          [roleId, full_name.trim(), normalizedEmail, phone.trim(), passwordHash]
        );

        await writeAuditLog(
          req.user!.userId,
          'CREATE_USER',
          'users',
          ins.insertId,
          null,
          { email: normalizedEmail, role_code },
          { conn, ipAddress: req.ip }
        );

        return ins.insertId;
      });

      res.status(201).json({ id: userId, message: 'Đã tạo tài khoản nhân sự mới.' });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error('[ADMIN/CREATE_USER]', err);
      res.status(500).json({ error: 'Không thể tạo tài khoản.' });
    }
  }
);

router.patch(
  '/users/:id/role',
  requireRole(['ADMIN']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const targetUserId = Number(req.params.id);
      const { role_code } = req.body as { role_code?: string };
      if (!role_code?.trim()) {
        res.status(400).json({ error: 'Vui lòng cung cấp role_code hợp lệ.' });
        return;
      }

      await withTransaction(async (conn) => {
        const [rows] = await conn.query<RowDataPacket[]>(
          `SELECT u.id, u.role_id, r.code AS role_code
           FROM users u JOIN roles r ON r.id = u.role_id
           WHERE u.id = ? FOR UPDATE`,
          [targetUserId]
        );
        if (rows.length === 0) {
          throw new HttpError(404, 'Không tìm thấy tài khoản.');
        }

        const [rRows] = await conn.query<RowDataPacket[]>(
          `SELECT id, code FROM roles WHERE code = ? LIMIT 1`,
          [role_code.trim()]
        );
        if (rRows.length === 0) {
          throw new HttpError(400, `Vai trò "${role_code}" không tồn tại.`);
        }

        const prevRole = rows[0].role_code;
        await conn.query(`UPDATE users SET role_id = ? WHERE id = ?`, [
          rRows[0].id,
          targetUserId,
        ]);

        await writeAuditLog(
          req.user!.userId,
          'UPDATE_USER_ROLE',
          'users',
          targetUserId,
          { role_code: prevRole },
          { role_code: rRows[0].code },
          { conn, ipAddress: req.ip }
        );
      });

      res.json({ message: 'Đã cập nhật vai trò người dùng & ghi nhật ký kiểm toán.' });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error('[ADMIN/USER_ROLE]', err);
      res.status(500).json({ error: 'Không thể cập nhật vai trò người dùng.' });
    }
  }
);

router.patch(
  '/users/:id/status',
  requireRole(['ADMIN']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const targetUserId = Number(req.params.id);
      const { is_active } = req.body as { is_active?: boolean };
      if (typeof is_active !== 'boolean') {
        res.status(400).json({ error: 'Trạng thái is_active phải là boolean.' });
        return;
      }

      if (targetUserId === req.user!.userId && !is_active) {
        res.status(400).json({ error: 'Không thể tự khóa tài khoản ADMIN đang đăng nhập.' });
        return;
      }

      await withTransaction(async (conn) => {
        const [rows] = await conn.query<RowDataPacket[]>(
          `SELECT id, is_active FROM users WHERE id = ? FOR UPDATE`,
          [targetUserId]
        );
        if (rows.length === 0) {
          throw new HttpError(404, 'Không tìm thấy tài khoản.');
        }

        const prevActive = Boolean(rows[0].is_active);
        await conn.query(`UPDATE users SET is_active = ? WHERE id = ?`, [
          is_active,
          targetUserId,
        ]);

        await writeAuditLog(
          req.user!.userId,
          is_active ? 'UNLOCK_USER' : 'LOCK_USER',
          'users',
          targetUserId,
          { is_active: prevActive },
          { is_active },
          { conn, ipAddress: req.ip }
        );
      });

      res.json({
        message: is_active ? 'Đã mở khóa tài khoản.' : 'Đã khóa tài khoản thành công.',
      });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error('[ADMIN/USER_STATUS]', err);
      res.status(500).json({ error: 'Không thể thay đổi trạng thái tài khoản.' });
    }
  }
);

router.patch(
  '/users/:id',
  requireRole(['ADMIN']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const targetUserId = Number(req.params.id);
      const { role_code, is_active } = req.body as {
        role_code?: string;
        is_active?: boolean;
      };

      await withTransaction(async (conn) => {
        const [rows] = await conn.query<RowDataPacket[]>(
          `SELECT u.id, u.role_id, u.is_active, r.code AS role_code
           FROM users u JOIN roles r ON r.id = u.role_id
           WHERE u.id = ? LIMIT 1`,
          [targetUserId]
        );
        if (rows.length === 0) {
          throw new HttpError(404, 'Không tìm thấy tài khoản.');
        }

        const prev = rows[0];
        let nextRoleId = prev.role_id;
        if (role_code) {
          const [rRows] = await conn.query<RowDataPacket[]>(
            `SELECT id FROM roles WHERE code = ? LIMIT 1`,
            [role_code]
          );
          if (rRows.length === 0) {
            throw new HttpError(400, `Vai trò "${role_code}" không hợp lệ.`);
          }
          nextRoleId = rRows[0].id;
        }

        const nextActive = typeof is_active === 'boolean' ? is_active : Boolean(prev.is_active);
        await conn.query(`UPDATE users SET role_id = ?, is_active = ? WHERE id = ?`, [
          nextRoleId,
          nextActive,
          targetUserId,
        ]);

        await writeAuditLog(
          req.user!.userId,
          'UPDATE_USER_RBAC',
          'users',
          targetUserId,
          { role_code: prev.role_code, is_active: Boolean(prev.is_active) },
          { role_code: role_code || prev.role_code, is_active: nextActive },
          { conn, ipAddress: req.ip }
        );
      });

      res.json({ message: 'Đã cập nhật phân quyền / trạng thái tài khoản.' });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error('[ADMIN/UPDATE_USER]', err);
      res.status(500).json({ error: 'Không thể cập nhật tài khoản.' });
    }
  }
);

router.get(
  '/audit-logs',
  requireRole(['ADMIN']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { user_id, userId, action, target_table, targetTable, search, limit } =
        req.query as Record<string, string | undefined>;

      const conditions: string[] = [];
      const params: unknown[] = [];

      const filterUserId = user_id || userId;
      if (filterUserId && Number.isFinite(Number(filterUserId))) {
        conditions.push('al.user_id = ?');
        params.push(Number(filterUserId));
      }
      if (action?.trim()) {
        conditions.push('al.action LIKE ?');
        params.push(`%${action.trim()}%`);
      }
      const filterTable = target_table || targetTable;
      if (filterTable?.trim()) {
        conditions.push('al.target_table = ?');
        params.push(filterTable.trim());
      }
      if (search?.trim()) {
        const q = `%${search.trim()}%`;
        conditions.push(
          '(u.full_name LIKE ? OR u.email LIKE ? OR al.action LIKE ? OR al.target_table LIKE ?)'
        );
        params.push(q, q, q, q);
      }

      const maxRows = Math.min(500, Math.max(1, Number(limit || 100)));
      const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT al.*, u.full_name, u.email
         FROM audit_logs al
         LEFT JOIN users u ON u.id = al.user_id
         ${where}
         ORDER BY al.created_at DESC, al.id DESC
         LIMIT ?`,
        [...params, maxRows]
      );
      res.json({ logs: rows });
    } catch (err) {
      console.error('[ADMIN/AUDIT_LOGS]', err);
      res.status(500).json({ error: 'Không thể tải nhật ký kiểm toán.' });
    }
  }
);

router.get(
  '/backup',
  requireRole(['ADMIN']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const tablesData: Record<string, RowDataPacket[]> = {};
      for (const table of BACKUP_TABLES) {
        if (table === 'users') {
          const [rows] = await pool.query<RowDataPacket[]>(
            `SELECT id, role_id, full_name, email, phone, is_active, created_at FROM users ORDER BY id ASC`
          );
          tablesData[table] = rows;
        } else {
          const [rows] = await pool.query<RowDataPacket[]>(`SELECT * FROM \`${table}\``);
          tablesData[table] = rows;
        }
      }

      await writeAuditLog(
        req.user!.userId,
        'EXPORT_DATABASE_BACKUP',
        'system',
        'lac_viet_smart_retail',
        null,
        { table_count: BACKUP_TABLES.length },
        { ipAddress: req.ip }
      );

      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="lac-viet-backup-${stamp}.json"`
      );
      res.json({
        database: 'lac_viet_smart_retail',
        exported_at: new Date().toISOString(),
        exported_by_user_id: req.user!.userId,
        table_count: BACKUP_TABLES.length,
        tables: tablesData,
      });
    } catch (err) {
      console.error('[ADMIN/BACKUP]', err);
      res.status(500).json({ error: 'Không thể xuất sao lưu cơ sở dữ liệu.' });
    }
  }
);

export default router;
