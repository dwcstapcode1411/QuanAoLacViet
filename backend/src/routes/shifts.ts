import { Router, Response } from 'express';
import { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { pool, withTransaction } from '../config/db';
import { AuthenticatedRequest, requireRole } from '../middleware/auth';
import { HttpError } from '../utils/pricing';
import { writeAuditLog } from '../utils/settings';

const router = Router();

router.get(
  '/',
  requireRole(['ADMIN', 'SHOP_MANAGER', 'SALES_STAFF', 'ACCOUNTANT']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const onlyMine = req.user!.role === 'SALES_STAFF';
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT ps.*,
                st.full_name AS staff_name,
                rec.full_name AS reconciled_by_name
         FROM pos_shifts ps
         JOIN users st ON st.id = ps.staff_id
         LEFT JOIN users rec ON rec.id = ps.reconciled_by
         ${onlyMine ? 'WHERE ps.staff_id = ?' : ''}
         ORDER BY ps.opened_at DESC, ps.id DESC
         LIMIT 50`,
        onlyMine ? [req.user!.userId] : []
      );
      res.json({ shifts: rows });
    } catch (err) {
      console.error('[SHIFTS/LIST]', err);
      res.status(500).json({ error: 'Không thể tải danh sách ca làm việc POS.' });
    }
  }
);

router.get(
  '/current',
  requireRole(['ADMIN', 'SHOP_MANAGER', 'SALES_STAFF']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT * FROM pos_shifts
         WHERE staff_id = ? AND closed_at IS NULL
         ORDER BY opened_at DESC
         LIMIT 1`,
        [req.user!.userId]
      );
      res.json({ shift: rows[0] ?? null });
    } catch (err) {
      console.error('[SHIFTS/CURRENT]', err);
      res.status(500).json({ error: 'Không thể kiểm tra ca làm việc hiện tại.' });
    }
  }
);

router.post(
  '/open',
  requireRole(['SALES_STAFF', 'SHOP_MANAGER', 'ADMIN']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const openingCash = Math.max(0, Number(req.body?.opening_cash || 0));

      const shift = await withTransaction(async (conn) => {
        const [existing] = await conn.query<RowDataPacket[]>(
          `SELECT id FROM pos_shifts WHERE staff_id = ? AND closed_at IS NULL LIMIT 1`,
          [req.user!.userId]
        );
        if (existing.length > 0) {
          throw new HttpError(400, 'Bạn đang có một ca POS chưa đóng.');
        }

        const [ins] = await conn.query<ResultSetHeader>(
          `INSERT INTO pos_shifts (staff_id, opening_cash, system_cash_expected, is_reconciled)
           VALUES (?, ?, ?, FALSE)`,
          [req.user!.userId, openingCash, openingCash]
        );

        await writeAuditLog(
          req.user!.userId,
          'OPEN_POS_SHIFT',
          'pos_shifts',
          ins.insertId,
          null,
          { opening_cash: openingCash },
          { conn, ipAddress: req.ip }
        );

        const [rows] = await conn.query<RowDataPacket[]>(
          `SELECT * FROM pos_shifts WHERE id = ?`,
          [ins.insertId]
        );
        return rows[0];
      });

      res.status(201).json({ shift, message: 'Đã mở ca làm việc POS thành công.' });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error('[SHIFTS/OPEN]', err);
      res.status(500).json({ error: 'Không thể mở ca POS.' });
    }
  }
);

async function closeShiftHandler(
  req: AuthenticatedRequest,
  res: Response,
  explicitShiftId?: number
) {
  try {
    const bodyShiftId = req.body?.shift_id ? Number(req.body.shift_id) : undefined;
    const closingCash = Math.max(0, Number(req.body?.closing_cash ?? 0));

    const closed = await withTransaction(async (conn) => {
      const targetId = explicitShiftId ?? bodyShiftId;
      let rows: RowDataPacket[];
      if (targetId) {
        [rows] = await conn.query<RowDataPacket[]>(
          `SELECT * FROM pos_shifts WHERE id = ? FOR UPDATE`,
          [targetId]
        );
      } else {
        [rows] = await conn.query<RowDataPacket[]>(
          `SELECT * FROM pos_shifts WHERE staff_id = ? AND closed_at IS NULL ORDER BY opened_at DESC LIMIT 1 FOR UPDATE`,
          [req.user!.userId]
        );
      }

      if (rows.length === 0) {
        throw new HttpError(404, 'Không tìm thấy ca làm việc POS đang mở.');
      }

      const s = rows[0];
      if (s.closed_at) {
        throw new HttpError(400, 'Ca làm việc này đã được đóng trước đó.');
      }
      if (req.user!.role === 'SALES_STAFF' && s.staff_id !== req.user!.userId) {
        throw new HttpError(403, 'Bạn chỉ được chốt ca do chính mình mở.');
      }

      const [[cashAgg]] = await conn.query<RowDataPacket[]>(
        `SELECT COALESCE(SUM(total_amount), 0) AS cash_sales
         FROM orders
         WHERE shift_id = ?
           AND payment_method = 'CASH'
           AND payment_status = 'PAID'
           AND order_status != 'CANCELLED'`,
        [s.id]
      );

      const expectedCash = Number(s.opening_cash) + Number(cashAgg.cash_sales || 0);

      await conn.query(
        `UPDATE pos_shifts
         SET closed_at = NOW(),
             closing_cash = ?,
             system_cash_expected = ?
         WHERE id = ?`,
        [closingCash, expectedCash, s.id]
      );

      await writeAuditLog(
        req.user!.userId,
        'CLOSE_POS_SHIFT',
        'pos_shifts',
        s.id,
        { closed_at: null, system_cash_expected: Number(s.system_cash_expected) },
        {
          closing_cash: closingCash,
          system_cash_expected: expectedCash,
          cash_sales: Number(cashAgg.cash_sales || 0),
          variance: closingCash - expectedCash,
        },
        { conn, ipAddress: req.ip }
      );

      return {
        shift_id: s.id,
        opening_cash: Number(s.opening_cash),
        cash_sales: Number(cashAgg.cash_sales || 0),
        closing_cash: closingCash,
        system_cash_expected: expectedCash,
        variance: closingCash - expectedCash,
      };
    });

    res.json({
      message: 'Đã chốt ca POS, chuyển Kế toán đối soát tiền mặt.',
      ...closed,
    });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    console.error('[SHIFTS/CLOSE]', err);
    res.status(500).json({ error: 'Không thể đóng ca POS.' });
  }
}

router.post(
  '/close',
  requireRole(['SALES_STAFF', 'SHOP_MANAGER', 'ADMIN']),
  (req: AuthenticatedRequest, res: Response) => closeShiftHandler(req, res)
);

router.post(
  '/:id/close',
  requireRole(['SALES_STAFF', 'SHOP_MANAGER', 'ADMIN']),
  (req: AuthenticatedRequest, res: Response) =>
    closeShiftHandler(req, res, Number(req.params.id))
);

router.patch(
  '/:id/reconcile',
  requireRole(['ACCOUNTANT', 'SHOP_MANAGER', 'ADMIN']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const shiftId = Number(req.params.id);

      await withTransaction(async (conn) => {
        const [rows] = await conn.query<RowDataPacket[]>(
          `SELECT * FROM pos_shifts WHERE id = ? FOR UPDATE`,
          [shiftId]
        );
        if (rows.length === 0) {
          throw new HttpError(404, 'Không tìm thấy ca làm việc.');
        }
        const s = rows[0];
        if (!s.closed_at) {
          throw new HttpError(400, 'Cần đóng ca POS trước khi Kế toán đối soát.');
        }
        if (s.is_reconciled) {
          throw new HttpError(400, 'Ca POS này đã được đối soát trước đó.');
        }

        await conn.query(
          `UPDATE pos_shifts SET is_reconciled = TRUE, reconciled_by = ? WHERE id = ?`,
          [req.user!.userId, shiftId]
        );

        await writeAuditLog(
          req.user!.userId,
          'RECONCILE_POS_SHIFT',
          'pos_shifts',
          shiftId,
          { is_reconciled: false },
          {
            is_reconciled: true,
            closing_cash: s.closing_cash,
            system_cash_expected: s.system_cash_expected,
          },
          { conn, ipAddress: req.ip }
        );
      });

      res.json({ message: 'Kế toán đã xác nhận đối soát ca POS.' });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error('[SHIFTS/RECONCILE]', err);
      res.status(500).json({ error: 'Không thể đối soát ca POS.' });
    }
  }
);

export default router;
