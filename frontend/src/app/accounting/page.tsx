'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Coins,
  CreditCard,
  Download,
  FileCheck2,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import RoleGate from '@/components/RoleGate';
import { useApp } from '@/context/AppContext';
import { apiFetch, API_BASE_URL, getStoredToken } from '@/lib/api';
import {
  DEPOSIT_STATUS_LABEL,
  formatDateOnly,
  formatDateTime,
  formatVnd,
  SHIPMENT_REF_LABEL,
  SHIPMENT_STATUS_LABEL,
} from '@/lib/format';
import { PosShiftRecord, RentalRecord, ShipmentRecord } from '@/types';

interface AccountingSummary {
  cash_flow: {
    pos_cash_revenue: number;
    qr_transfer_revenue: number;
    cod_paid_order_revenue: number;
    cod_unpaid_order_receivable: number;
    shipper_cod_collected: number;
    shipper_cod_uncollected: number;
    shipper_cod_delivered_pending_reconcile: number;
    shipper_cod_in_transit: number;
    uncollected_shipment_count?: number;
  };
  deposits_and_rentals: {
    rental_fee_revenue: number;
    late_penalty_revenue: number;
    held_deposits: number;
    refunded_deposits: number;
    deducted_deposits: number;
  };
  shifts: {
    total_shifts?: number;
    unreconciled_shifts: number;
    open_shifts: number;
    reconciled_cash_total: number;
  };
}

export default function AccountingPage() {
  const { user } = useApp();
  const isAuthorized = Boolean(
    user && ['ACCOUNTANT', 'SHOP_MANAGER', 'ADMIN'].includes(user.role)
  );

  const [summary, setSummary] = useState<AccountingSummary | null>(null);
  const [shifts, setShifts] = useState<PosShiftRecord[]>([]);
  const [shipments, setShipments] = useState<ShipmentRecord[]>([]);
  const [rentals, setRentals] = useState<RentalRecord[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const loadData = useCallback(async () => {
    if (!isAuthorized) return;
    try {
      const [sumRes, shfRes, shpRes, rntRes] = await Promise.all([
        apiFetch<AccountingSummary>('/api/accounting/summary'),
        apiFetch<{ shifts: PosShiftRecord[] }>('/api/accounting/shifts'),
        apiFetch<{ shipments: ShipmentRecord[] }>('/api/shipments'),
        apiFetch<{ rentals: RentalRecord[] }>('/api/rentals'),
      ]);
      setSummary(sumRes);
      setShifts(shfRes.shifts || []);
      setShipments(shpRes.shipments || []);
      setRentals(rntRes.rentals || []);
    } catch (err) {
      console.error(err);
    }
  }, [isAuthorized]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleReconcileShift = async (shiftId: number) => {
    setFeedback(null);
    try {
      const res = await apiFetch<{ message: string }>(
        `/api/accounting/shifts/${shiftId}/reconcile`,
        { method: 'PATCH' }
      );
      setFeedback({ type: 'ok', text: res.message });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  };

  const handleReconcileCod = async (shipmentId: number) => {
    setFeedback(null);
    try {
      const res = await apiFetch<{ message: string }>(
        `/api/shipments/${shipmentId}/reconcile-cod`,
        { method: 'PATCH' }
      );
      setFeedback({ type: 'ok', text: res.message });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  };

  const handleExportCsv = async () => {
    setFeedback(null);
    try {
      const token = getStoredToken();
      const res = await fetch(`${API_BASE_URL}/api/accounting/export-csv`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Không thể xuất file CSV.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `lac-viet-accounting-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      setFeedback({
        type: 'ok',
        text: 'Đã tải xuống báo cáo tài chính & công nợ (.csv).',
      });
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  };

  return (
    <RoleGate
      allowedRoles={['ACCOUNTANT', 'SHOP_MANAGER', 'ADMIN']}
      pageTitle="Phân Hệ Kế Toán & Đối Soát Tài Chính"
      pageSubtitle="Vui lòng đăng nhập bằng tài khoản Kế toán hoặc Quản lý cửa hàng."
    >
      <div className="space-y-6">
        {/* Header */}
        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-serif text-2xl font-bold text-lac-crimson sm:text-3xl">
                Kế Toán &amp; Đối Soát Dòng Tiền Đa Kênh
              </h1>
              <p className="mt-1 text-xs text-stone-500">
                Tổng hợp Tiền mặt POS, Chuyển khoản QR, COD Shipper đã thu vs chưa nộp, Quỹ tiền cọc (Đang giữ / Đã hoàn / Khấu trừ) &amp; Phạt trễ hạn.
              </p>
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-2 rounded-2xl bg-lac-jade px-5 py-2.5 text-xs font-bold text-white shadow hover:bg-emerald-900"
            >
              <Download className="h-4 w-4" />
              Xuất báo cáo tài chính (CSV/Excel)
            </button>
          </div>
        </div>

        {/* Summary KPI Grid */}
        {summary && (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <div className="card-lac p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-stone-500">
                <span>Tiền mặt quầy POS</span>
                <Wallet className="h-4 w-4 text-lac-crimson" />
              </div>
              <div className="mt-2 font-serif text-xl font-bold text-lac-crimson">
                {formatVnd(summary.cash_flow.pos_cash_revenue)}
              </div>
              <div className="mt-1 text-[11px] text-stone-600">
                Ca đã duyệt: {formatVnd(summary.shifts.reconciled_cash_total)}
              </div>
            </div>

            <div className="card-lac p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-stone-500">
                <span>Chuyển khoản QR</span>
                <CreditCard className="h-4 w-4 text-sky-700" />
              </div>
              <div className="mt-2 font-serif text-xl font-bold text-sky-900">
                {formatVnd(summary.cash_flow.qr_transfer_revenue)}
              </div>
              <div className="mt-1 text-[11px] text-stone-600">
                Khớp thanh toán tức thì
              </div>
            </div>

            <div className="card-lac p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-stone-500">
                <span>COD Shipper (Đã thu vs Chưa nộp)</span>
                <Coins className="h-4 w-4 text-amber-700" />
              </div>
              <div className="mt-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-emerald-700 font-semibold">Đã thu về:</span>
                  <strong className="text-emerald-800">
                    {formatVnd(summary.cash_flow.shipper_cod_collected)}
                  </strong>
                </div>
                <div className="mt-1 flex justify-between">
                  <span className="text-red-700 font-semibold">Chưa nộp:</span>
                  <strong className="text-red-700">
                    {formatVnd(summary.cash_flow.shipper_cod_uncollected)}
                  </strong>
                </div>
              </div>
              <div className="mt-1.5 text-[11px] text-stone-500">
                Đang giao: {formatVnd(summary.cash_flow.shipper_cod_in_transit)}
              </div>
            </div>

            <div className="card-lac p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-stone-500">
                <span>Quỹ Tiền Cọc Thuê Đồ</span>
                <ShieldCheck className="h-4 w-4 text-lac-jade" />
              </div>
              <div className="mt-2 space-y-1 text-[11px]">
                <div className="flex justify-between">
                  <span className="font-semibold text-amber-800">Đang giữ:</span>
                  <strong className="text-amber-900">
                    {formatVnd(summary.deposits_and_rentals.held_deposits)}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="font-semibold text-emerald-700">Đã hoàn:</span>
                  <strong className="text-emerald-800">
                    {formatVnd(summary.deposits_and_rentals.refunded_deposits)}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="font-semibold text-red-700">Khấu trừ phạt:</span>
                  <strong className="text-red-800">
                    {formatVnd(summary.deposits_and_rentals.deducted_deposits)}
                  </strong>
                </div>
              </div>
            </div>

            <div className="card-lac p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-stone-500">
                <span>Phạt trễ hạn &amp; Ca chờ</span>
                <AlertTriangle className="h-4 w-4 text-lac-gold" />
              </div>
              <div className="mt-2 font-serif text-xl font-bold text-lac-ink">
                {formatVnd(summary.deposits_and_rentals.late_penalty_revenue)}
              </div>
              <div className="mt-1 text-[11px] text-stone-600">
                Phí thuê: {formatVnd(summary.deposits_and_rentals.rental_fee_revenue)} • Chờ đối soát:{' '}
                <strong className="text-lac-crimson">
                  {summary.shifts.unreconciled_shifts} ca
                </strong>
              </div>
            </div>
          </div>
        )}

        {feedback && (
          <div
            className={`flex items-center gap-2 rounded-2xl border p-3.5 text-xs font-semibold ${
              feedback.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-red-200 bg-red-50 text-red-900'
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {feedback.text}
          </div>
        )}

        {/* POS Shifts Reconciliation Table */}
        <section className="card-lac space-y-4 p-6">
          <h2 className="flex items-center gap-2 font-serif text-lg font-bold text-lac-crimson">
            <FileCheck2 className="h-5 w-5 text-lac-gold" />
            Bảng Đối Soát Ca Làm Việc POS
          </h2>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-stone-200 bg-lac-cream/70 text-stone-600">
                <tr>
                  <th className="p-3">Ca / Nhân viên POS</th>
                  <th className="p-3">Thời gian mở → đóng</th>
                  <th className="p-3 text-right">Đầu ca</th>
                  <th className="p-3 text-right">Hệ thống tính</th>
                  <th className="p-3 text-right">Thực đếm cuối ca</th>
                  <th className="p-3 text-right">Chênh lệch</th>
                  <th className="p-3 text-right">Đối soát</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {shifts.map((s) => {
                  const diff =
                    s.closing_cash !== null
                      ? Number(s.closing_cash) - Number(s.system_cash_expected)
                      : 0;
                  return (
                    <tr key={s.id} className="hover:bg-lac-cream/30">
                      <td className="p-3">
                        <div className="font-bold text-lac-ink">
                          Ca #{s.id} • {s.staff_name}
                        </div>
                      </td>
                      <td className="p-3 text-stone-500">
                        <div>Mở: {formatDateTime(s.opened_at)}</div>
                        <div>Đóng: {s.closed_at ? formatDateTime(s.closed_at) : 'Đang mở'}</div>
                      </td>
                      <td className="p-3 text-right font-medium">
                        {formatVnd(s.opening_cash)}
                      </td>
                      <td className="p-3 text-right font-bold text-lac-ink">
                        {formatVnd(s.system_cash_expected)}
                      </td>
                      <td className="p-3 text-right font-bold text-lac-crimson">
                        {s.closing_cash !== null ? formatVnd(s.closing_cash) : '—'}
                      </td>
                      <td className="p-3 text-right">
                        {s.closing_cash !== null ? (
                          <span
                            className={`font-bold ${
                              diff === 0 ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {diff > 0 ? `+${formatVnd(diff)}` : formatVnd(diff)}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="p-3 text-right">
                        {s.is_reconciled ? (
                          <span className="inline-block rounded-full bg-emerald-100 px-3 py-1 text-[11px] font-bold text-emerald-900">
                            Đã đối soát ({s.reconciled_by_name})
                          </span>
                        ) : s.closed_at ? (
                          <button
                            type="button"
                            onClick={() => handleReconcileShift(s.id)}
                            className="rounded-xl bg-lac-crimson px-3.5 py-1.5 text-[11px] font-bold text-white hover:bg-lac-terracotta"
                          >
                            Xác nhận đã đối soát
                          </button>
                        ) : (
                          <span className="inline-block rounded-full bg-amber-100 px-3 py-1 text-[11px] font-bold text-amber-900">
                            Ca đang hoạt động
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* COD Shipper & Rental Deposit Ledger */}
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="card-lac space-y-3 p-6">
            <h2 className="flex items-center gap-2 font-serif text-lg font-bold text-lac-crimson">
              <Coins className="h-5 w-5 text-lac-gold" />
              Đối Soát Tiền Thu Hộ COD Shipper
            </h2>
            <div className="space-y-2.5">
              {shipments
                .filter((sp) => Number(sp.cod_amount) > 0)
                .map((sp) => (
                  <div
                    key={sp.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 p-3.5 text-xs"
                  >
                    <div>
                      <div className="font-mono font-bold text-lac-crimson">
                        {sp.tracking_code} •{' '}
                        <span className="font-sans text-stone-700">
                          {SHIPMENT_REF_LABEL[sp.reference_type] || sp.reference_type}
                        </span>
                      </div>
                      <div className="text-stone-500">
                        {sp.recipient_name} • Shipper: {sp.shipper_name || 'Chưa gán'} •{' '}
                        <strong>{SHIPMENT_STATUS_LABEL[sp.status] || sp.status}</strong>
                      </div>
                      <div className="mt-1 font-bold text-lac-ink">
                        COD: {formatVnd(sp.cod_amount)}
                      </div>
                    </div>
                    {sp.is_cod_collected ? (
                      <span className="rounded-full bg-emerald-100 px-3 py-1 text-[11px] font-bold text-emerald-900">
                        Đã thu &amp; đối soát COD
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleReconcileCod(sp.id)}
                        className="rounded-xl bg-lac-jade px-3.5 py-2 text-[11px] font-bold text-white"
                      >
                        Xác nhận đã nhận tiền COD
                      </button>
                    )}
                  </div>
                ))}
            </div>
          </section>

          <section className="card-lac space-y-3 p-6">
            <h2 className="font-serif text-lg font-bold text-lac-crimson">
              Sổ Theo Dõi Tiền Cọc Cho Thuê Trang Phục
            </h2>
            <div className="space-y-2">
              {rentals.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-stone-200 bg-lac-cream/50 px-4 py-3 text-xs"
                >
                  <div>
                    <span className="font-mono font-bold text-lac-jade">
                      {r.rental_code}
                    </span>{' '}
                    • <strong>{r.customer_name}</strong>
                    <div className="text-[11px] text-stone-500">
                      {formatDateOnly(r.start_date)} → {formatDateOnly(r.end_date)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div>
                      Phí: <strong>{formatVnd(r.total_rental_fee)}</strong> • Cọc:{' '}
                      <strong>{formatVnd(r.total_deposit)}</strong>
                    </div>
                    <div className="mt-0.5 flex items-center justify-end gap-2">
                      {Number(r.penalty_fee) > 0 && (
                        <span className="font-bold text-red-700">
                          Phạt: {formatVnd(r.penalty_fee)}
                        </span>
                      )}
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          r.deposit_status === 'HELD'
                            ? 'bg-amber-100 text-amber-900'
                            : r.deposit_status === 'DEDUCTED'
                            ? 'bg-red-100 text-red-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {DEPOSIT_STATUS_LABEL[r.deposit_status] || r.deposit_status}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </RoleGate>
  );
}
