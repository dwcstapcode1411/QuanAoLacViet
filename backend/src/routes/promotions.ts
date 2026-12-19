import { Router, Request, Response } from 'express';
import { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { pool, withTransaction } from '../config/db';
import { AuthenticatedRequest, requireRole } from '../middleware/auth';
import { HttpError, validateAndComputePromotion } from '../utils/pricing';
import { writeAuditLog } from '../utils/settings';

const router = Router();

router.get('/active', async (_req: Request, res: Response) => {
  try {
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT * FROM promotions
       WHERE is_active = TRUE AND NOW() BETWEEN start_date AND end_date
       ORDER BY id ASC`
    );
    res.json({ promotions: rows });
  } catch (err) {
    console.error('[PROMOTIONS/ACTIVE]', err);
    res.status(500).json({ error: 'Không thể tải danh sách ưu đãi ngày lễ.' });
  }
});

router.get('/', async (req: Request, res: Response) => {
  try {
    const showAll = req.query.all === 'true';
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT * FROM promotions
       ${showAll ? '' : 'WHERE is_active = TRUE AND NOW() BETWEEN start_date AND end_date'}
       ORDER BY id ASC`
    );
    res.json({ promotions: rows });
  } catch (err) {
    console.error('[PROMOTIONS/LIST]', err);
    res.status(500).json({ error: 'Không thể tải danh sách ưu đãi ngày lễ.' });
  }
});

router.post('/validate', async (req: Request, res: Response) => {
  try {
    const { code, subtotal, scope } = req.body as {
      code?: string;
      subtotal?: number;
      scope?: 'SALE' | 'RENTAL';
    };

    if (!code?.trim()) {
      res.status(400).json({ error: 'Vui lòng nhập mã ưu đãi.' });
      return;
    }

    const conn = await pool.getConnection();
    try {
      const result = await validateAndComputePromotion(
        conn,
        code,
        Number(subtotal || 0),
        scope === 'RENTAL' ? 'RENTAL' : 'SALE'
      );
      res.json({ promotion: result });
    } finally {
      conn.release();
    }
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    console.error('[PROMOTIONS/VALIDATE]', err);
    res.status(500).json({ error: 'Không thể kiểm tra mã ưu đãi.' });
  }
});

router.post(
  '/',
  requireRole(['ADMIN', 'SHOP_MANAGER']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const {
        code,
        name,
        holiday_theme,
        description,
        discount_type,
        discount_value,
        min_order_amount,
        applicable_to,
        start_date,
        end_date,
      } = req.body;

      if (!code?.trim() || !name?.trim() || !discount_type || discount_value === undefined) {
        res.status(400).json({ error: 'Thiếu thông tin chương trình ưu đãi bắt buộc.' });
        return;
      }

      const id = await withTransaction(async (conn) => {
        const cleanCode = code.trim().toUpperCase();
        const [result] = await conn.query<ResultSetHeader>(
          `INSERT INTO promotions
            (code, name, holiday_theme, description, discount_type, discount_value, min_order_amount, applicable_to, start_date, end_date, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE)`,
          [
            cleanCode,
            name.trim(),
            holiday_theme || null,
            description || null,
            discount_type,
            Number(discount_value),
            Number(min_order_amount || 0),
            applicable_to || 'ALL',
            start_date || '2026-01-01 00:00:00',
            end_date || '2027-12-31 23:59:59',
          ]
        );
        await writeAuditLog(
          req.user!.userId,
          'CREATE_PROMOTION',
          'promotions',
          result.insertId,
          null,
          { code: cleanCode, name, discount_type, discount_value },
          { conn, ipAddress: req.ip }
        );
        return result.insertId;
      });

      res.status(201).json({ id, message: 'Đã phát hành chương trình ưu đãi ngày lễ mới.' });
    } catch (err) {
      console.error('[PROMOTIONS/CREATE]', err);
      res.status(500).json({ error: 'Không thể tạo ưu đãi (kiểm tra trùng mã).' });
    }
  }
);

async function updatePromotionHandler(req: AuthenticatedRequest, res: Response) {
  try {
    const id = Number(req.params.id);
    const {
      name,
      holiday_theme,
      description,
      discount_type,
      discount_value,
      min_order_amount,
      applicable_to,
      start_date,
      end_date,
      is_active,
    } = req.body;

    await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>(
        `SELECT * FROM promotions WHERE id = ? FOR UPDATE`,
        [id]
      );
      if (rows.length === 0) {
        throw new HttpError(404, 'Không tìm thấy chương trình ưu đãi.');
      }

      await conn.query(
        `UPDATE promotions
         SET name = COALESCE(?, name),
             holiday_theme = COALESCE(?, holiday_theme),
             description = COALESCE(?, description),
             discount_type = COALESCE(?, discount_type),
             discount_value = COALESCE(?, discount_value),
             min_order_amount = COALESCE(?, min_order_amount),
             applicable_to = COALESCE(?, applicable_to),
             start_date = COALESCE(?, start_date),
             end_date = COALESCE(?, end_date),
             is_active = COALESCE(?, is_active)
         WHERE id = ?`,
        [
          name ?? null,
          holiday_theme ?? null,
          description ?? null,
          discount_type ?? null,
          discount_value ?? null,
          min_order_amount ?? null,
          applicable_to ?? null,
          start_date ?? null,
          end_date ?? null,
          typeof is_active === 'boolean' ? is_active : null,
          id,
        ]
      );

      await writeAuditLog(
        req.user!.userId,
        'UPDATE_PROMOTION',
        'promotions',
        id,
        { code: rows[0].code, is_active: Boolean(rows[0].is_active) },
        req.body,
        { conn, ipAddress: req.ip }
      );
    });

    res.json({ message: 'Đã cập nhật chương trình ưu đãi.' });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    console.error('[PROMOTIONS/UPDATE]', err);
    res.status(500).json({ error: 'Không thể cập nhật ưu đãi.' });
  }
}

router.patch('/:id', requireRole(['ADMIN', 'SHOP_MANAGER']), updatePromotionHandler);
router.put('/:id', requireRole(['ADMIN', 'SHOP_MANAGER']), updatePromotionHandler);

router.delete(
  '/:id',
  requireRole(['ADMIN', 'SHOP_MANAGER']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      await withTransaction(async (conn) => {
        const [rows] = await conn.query<RowDataPacket[]>(
          `SELECT * FROM promotions WHERE id = ? FOR UPDATE`,
          [id]
        );
        if (rows.length === 0) {
          throw new HttpError(404, 'Không tìm thấy ưu đãi.');
        }

        const [usedOrders] = await conn.query<RowDataPacket[]>(
          `SELECT COUNT(*) AS cnt FROM orders WHERE promotion_code = ?`,
          [rows[0].code]
        );
        const [usedRentals] = await conn.query<RowDataPacket[]>(
          `SELECT COUNT(*) AS cnt FROM rentals WHERE promotion_code = ?`,
          [rows[0].code]
        );

        const usedCount =
          Number(usedOrders[0].cnt || 0) + Number(usedRentals[0].cnt || 0);
        if (usedCount > 0) {
          await conn.query(`UPDATE promotions SET is_active = FALSE WHERE id = ?`, [id]);
        } else {
          await conn.query(`DELETE FROM promotions WHERE id = ?`, [id]);
        }

        await writeAuditLog(
          req.user!.userId,
          usedCount > 0 ? 'DEACTIVATE_PROMOTION' : 'DELETE_PROMOTION',
          'promotions',
          id,
          { code: rows[0].code },
          { deleted: usedCount === 0, is_active: false },
          { conn, ipAddress: req.ip }
        );
      });

      res.json({ message: 'Đã xóa / ngưng kích hoạt mã ưu đãi.' });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error('[PROMOTIONS/DELETE]', err);
      res.status(500).json({ error: 'Không thể xóa chương trình ưu đãi.' });
    }
  }
);

export default router;
