import { Router, Response } from 'express';
import { RowDataPacket } from 'mysql2/promise';
import { pool, withTransaction } from '../config/db';
import { AuthenticatedRequest, requireRole } from '../middleware/auth';
import { HttpError } from '../utils/pricing';
import { writeAuditLog } from '../utils/settings';

const router = Router();

function csvEscape(val: unknown): string {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

router.get(
  '/summary',
  requireRole(['ACCOUNTANT', 'SHOP_MANAGER', 'ADMIN']),
  async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const [[orderCashFlow]] = await pool.query<RowDataPacket[]>(
        `SELECT
           COALESCE(SUM(CASE WHEN payment_method = 'CASH' AND payment_status = 'PAID' AND order_status != 'CANCELLED' THEN total_amount ELSE 0 END), 0) AS pos_cash_revenue,
           COALESCE(SUM(CASE WHEN payment_method = 'QR_TRANSFER' AND payment_status = 'PAID' AND order_status != 'CANCELLED' THEN total_amount ELSE 0 END), 0) AS qr_transfer_revenue,
           COALESCE(SUM(CASE WHEN payment_method = 'COD' AND payment_status = 'PAID' AND order_status != 'CANCELLED' THEN total_amount ELSE 0 END), 0) AS cod_paid_order_revenue,
           COALESCE(SUM(CASE WHEN payment_method = 'COD' AND payment_status = 'UNPAID' AND order_status != 'CANCELLED' THEN total_amount ELSE 0 END), 0) AS cod_unpaid_order_receivable
         FROM orders`
      );

      const [[shipmentCodFlow]] = await pool.query<RowDataPacket[]>(
        `SELECT
           COALESCE(SUM(CASE WHEN is_cod_collected = TRUE THEN cod_amount ELSE 0 END), 0) AS shipper_cod_collected,
           COALESCE(SUM(CASE WHEN is_cod_collected = FALSE AND status != 'FAILED' THEN cod_amount ELSE 0 END), 0) AS shipper_cod_uncollected,
           COALESCE(SUM(CASE WHEN status = 'DELIVERED' AND is_cod_collected = FALSE THEN cod_amount ELSE 0 END), 0) AS shipper_cod_delivered_pending_reconcile,
           COALESCE(SUM(CASE WHEN status IN ('WAITING_PICKUP', 'PICKED_UP', 'DELIVERING') AND is_cod_collected = FALSE THEN cod_amount ELSE 0 END), 0) AS shipper_cod_in_transit,
           COUNT(CASE WHEN cod_amount > 0 AND is_cod_collected = FALSE AND status != 'FAILED' THEN 1 END) AS uncollected_shipment_count
         FROM shipments`
      );

      const [[rentalDepositFlow]] = await pool.query<RowDataPacket[]>(
        `SELECT
           COALESCE(SUM(CASE WHEN status != 'CANCELLED' THEN total_rental_fee ELSE 0 END), 0) AS rental_fee_revenue,
           COALESCE(SUM(CASE WHEN status != 'CANCELLED' THEN penalty_fee ELSE 0 END), 0) AS late_penalty_revenue,
           COALESCE(SUM(CASE WHEN status != 'CANCELLED' AND deposit_status = 'HELD' THEN total_deposit ELSE 0 END), 0) AS held_deposits,
           COALESCE(SUM(CASE WHEN status != 'CANCELLED' AND deposit_status = 'REFUNDED' THEN total_deposit ELSE 0 END), 0) AS refunded_deposits,
           COALESCE(SUM(CASE WHEN status != 'CANCELLED' AND deposit_status = 'DEDUCTED' THEN total_deposit ELSE 0 END), 0) AS deducted_deposits
         FROM rentals`
      );

      const [[shiftStats]] = await pool.query<RowDataPacket[]>(
        `SELECT
           COUNT(*) AS total_shifts,
           COUNT(CASE WHEN closed_at IS NULL THEN 1 END) AS open_shifts,
           COUNT(CASE WHEN closed_at IS NOT NULL AND is_reconciled = FALSE THEN 1 END) AS unreconciled_shifts,
           COALESCE(SUM(CASE WHEN is_reconciled = TRUE THEN closing_cash ELSE 0 END), 0) AS reconciled_cash_total
         FROM pos_shifts`
      );

      res.json({
        cash_flow: {
          pos_cash_revenue: Number(orderCashFlow.pos_cash_revenue || 0),
          qr_transfer_revenue: Number(orderCashFlow.qr_transfer_revenue || 0),
          cod_paid_order_revenue: Number(orderCashFlow.cod_paid_order_revenue || 0),
          cod_unpaid_order_receivable: Number(orderCashFlow.cod_unpaid_order_receivable || 0),
          shipper_cod_collected: Number(shipmentCodFlow.shipper_cod_collected || 0),
          shipper_cod_uncollected: Number(shipmentCodFlow.shipper_cod_uncollected || 0),
          shipper_cod_delivered_pending_reconcile: Number(
            shipmentCodFlow.shipper_cod_delivered_pending_reconcile || 0
          ),
          shipper_cod_in_transit: Number(shipmentCodFlow.shipper_cod_in_transit || 0),
          uncollected_shipment_count: Number(shipmentCodFlow.uncollected_shipment_count || 0),
        },
        deposits_and_rentals: {
          rental_fee_revenue: Number(rentalDepositFlow.rental_fee_revenue || 0),
          late_penalty_revenue: Number(rentalDepositFlow.late_penalty_revenue || 0),
          held_deposits: Number(rentalDepositFlow.held_deposits || 0),
          refunded_deposits: Number(rentalDepositFlow.refunded_deposits || 0),
          deducted_deposits: Number(rentalDepositFlow.deducted_deposits || 0),
        },
        shifts: shiftStats,
      });
    } catch (err) {
      console.error('[ACCOUNTING/SUMMARY]', err);
      res.status(500).json({ error: 'Không thể tải báo cáo tổng hợp kế toán.' });
    }
  }
);

router.get(
  '/shifts',
  requireRole(['ACCOUNTANT', 'SHOP_MANAGER', 'ADMIN']),
  async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT ps.*,
                st.full_name AS staff_name,
                st.email AS staff_email,
                rec.full_name AS reconciled_by_name,
                CASE
                  WHEN ps.closing_cash IS NOT NULL THEN ps.closing_cash - ps.system_cash_expected
                  ELSE NULL
                END AS variance
         FROM pos_shifts ps
         JOIN users st ON st.id = ps.staff_id
         LEFT JOIN users rec ON rec.id = ps.reconciled_by
         ORDER BY ps.is_reconciled ASC, ps.opened_at DESC, ps.id DESC
         LIMIT 100`
      );
      res.json({ shifts: rows });
    } catch (err) {
      console.error('[ACCOUNTING/SHIFTS]', err);
      res.status(500).json({ error: 'Không thể tải danh sách ca POS cho kế toán.' });
    }
  }
);

router.patch(
  '/shifts/:id/reconcile',
  requireRole(['ACCOUNTANT', 'SHOP_MANAGER', 'ADMIN']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const shiftId = Number(req.params.id);

      const reconciled = await withTransaction(async (conn) => {
        const [rows] = await conn.query<RowDataPacket[]>(
          `SELECT * FROM pos_shifts WHERE id = ? FOR UPDATE`,
          [shiftId]
        );
        if (rows.length === 0) {
          throw new HttpError(404, 'Không tìm thấy ca làm việc POS.');
        }

        const s = rows[0];
        if (!s.closed_at) {
          throw new HttpError(400, 'Nhân viên bán hàng chưa đóng ca POS này.');
        }
        if (s.is_reconciled) {
          throw new HttpError(400, 'Ca làm việc này đã được kế toán đối soát trước đó.');
        }

        await conn.query(
          `UPDATE pos_shifts SET is_reconciled = TRUE, reconciled_by = ? WHERE id = ?`,
          [req.user!.userId, shiftId]
        );

        const variance = Number(s.closing_cash || 0) - Number(s.system_cash_expected || 0);

        await writeAuditLog(
          req.user!.userId,
          'ACCOUNTANT_RECONCILE_SHIFT',
          'pos_shifts',
          shiftId,
          { is_reconciled: false },
          {
            is_reconciled: true,
            opening_cash: Number(s.opening_cash),
            closing_cash: Number(s.closing_cash),
            system_cash_expected: Number(s.system_cash_expected),
            variance,
          },
          { conn, ipAddress: req.ip }
        );

        return {
          shift_id: shiftId,
          closing_cash: Number(s.closing_cash),
          system_cash_expected: Number(s.system_cash_expected),
          variance,
        };
      });

      res.json({
        message: `Đã đối soát khớp ca POS #${reconciled.shift_id} (Chênh lệch: ${reconciled.variance.toLocaleString('vi-VN')}đ).`,
        ...reconciled,
      });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error('[ACCOUNTING/RECONCILE_SHIFT]', err);
      res.status(500).json({ error: 'Không thể duyệt đối soát ca làm việc.' });
    }
  }
);

router.get(
  '/export-csv',
  requireRole(['ACCOUNTANT', 'SHOP_MANAGER', 'ADMIN']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const [orders] = await pool.query<RowDataPacket[]>(
        `SELECT o.order_code, o.channel, o.payment_method, o.payment_status, o.order_status,
                o.discount_amount, o.total_amount, o.created_at,
                COALESCE(cu.full_name, 'Khách vãng lai') AS customer_name,
                COALESCE(cu.phone, '') AS customer_phone
         FROM orders o
         LEFT JOIN users cu ON cu.id = o.customer_id
         ORDER BY o.created_at DESC`
      );

      const [rentals] = await pool.query<RowDataPacket[]>(
        `SELECT rental_code, channel, customer_name, customer_phone, start_date, end_date,
                total_rental_fee, total_deposit, deposit_status, penalty_fee, status, created_at
         FROM rentals
         ORDER BY created_at DESC`
      );

      const [shipments] = await pool.query<RowDataPacket[]>(
        `SELECT tracking_code, reference_type, reference_id, recipient_name, recipient_phone,
                cod_amount, is_cod_collected, status, updated_at
         FROM shipments
         WHERE cod_amount > 0
         ORDER BY updated_at DESC`
      );

      const lines: string[] = [];
      lines.push(
        [
          'Loại chứng từ',
          'Mã giao dịch',
          'Kênh / Phân loại',
          'Khách hàng',
          'SĐT',
          'Phương thức / Trạng thái thanh toán',
          'Trạng thái vận hành',
          'Doanh thu / Phí (VNĐ)',
          'Tiền cọc / COD công nợ (VNĐ)',
          'Phạt trễ hạn (VNĐ)',
          'Thời gian',
        ]
          .map(csvEscape)
          .join(',')
      );

      for (const o of orders) {
        lines.push(
          [
            'DON_BAN_DUT',
            o.order_code,
            o.channel,
            o.customer_name,
            o.customer_phone,
            `${o.payment_method} (${o.payment_status})`,
            o.order_status,
            o.total_amount,
            o.payment_method === 'COD' && o.payment_status === 'UNPAID' ? o.total_amount : 0,
            0,
            new Date(o.created_at).toISOString(),
          ]
            .map(csvEscape)
            .join(',')
        );
      }

      for (const r of rentals) {
        lines.push(
          [
            'HOP_DONG_THUE',
            r.rental_code,
            r.channel,
            r.customer_name,
            r.customer_phone,
            `Cọc: ${r.deposit_status}`,
            r.status,
            r.total_rental_fee,
            r.deposit_status === 'HELD' ? r.total_deposit : 0,
            r.penalty_fee,
            new Date(r.created_at).toISOString(),
          ]
            .map(csvEscape)
            .join(',')
        );
      }

      for (const s of shipments) {
        lines.push(
          [
            'CONG_NO_COD_SHIPPER',
            s.tracking_code,
            `${s.reference_type} #${s.reference_id}`,
            s.recipient_name,
            s.recipient_phone,
            s.is_cod_collected ? 'ĐÃ THU COD' : 'CHƯA THU / CHỜ NỘP COD',
            s.status,
            s.is_cod_collected ? s.cod_amount : 0,
            s.is_cod_collected ? 0 : s.cod_amount,
            0,
            new Date(s.updated_at).toISOString(),
          ]
            .map(csvEscape)
            .join(',')
        );
      }

      await writeAuditLog(
        req.user!.userId,
        'EXPORT_ACCOUNTING_CSV',
        'orders',
        'accounting_report',
        null,
        { order_rows: orders.length, rental_rows: rentals.length, cod_rows: shipments.length },
        { ipAddress: req.ip }
      );

      const stamp = new Date().toISOString().slice(0, 10);
      const csvBody = '\uFEFF' + lines.join('\r\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="lac-viet-accounting-${stamp}.csv"`
      );
      res.send(csvBody);
    } catch (err) {
      console.error('[ACCOUNTING/EXPORT_CSV]', err);
      res.status(500).json({ error: 'Không thể xuất báo cáo CSV.' });
    }
  }
);

export default router;
