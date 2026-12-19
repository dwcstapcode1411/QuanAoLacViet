'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Coins,
  MapPin,
  Package,
  Phone,
  Truck,
  XCircle,
} from 'lucide-react';
import RoleGate from '@/components/RoleGate';
import { useApp } from '@/context/AppContext';
import { apiFetch } from '@/lib/api';
import { formatDateTime, formatVnd } from '@/lib/format';
import { ShipmentRecord } from '@/types';

const REF_TYPE_META: Record<
  ShipmentRecord['reference_type'],
  { label: string; cls: string }
> = {
  ORDER: {
    label: 'Giao đơn mua',
    cls: 'bg-lac-sand text-lac-crimson border-lac-gold/40',
  },
  RENTAL_DELIVERY: {
    label: 'Giao đồ thuê',
    cls: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  RENTAL_PICKUP: {
    label: 'Thu hồi đồ thuê',
    cls: 'bg-sky-100 text-sky-900 border-sky-300',
  },
};

const STATUS_META: Record<ShipmentRecord['status'], { label: string; cls: string }> = {
  WAITING_PICKUP: {
    label: 'Chờ lấy tại shop',
    cls: 'bg-amber-100 text-amber-900',
  },
  PICKED_UP: {
    label: 'Đã lấy hàng',
    cls: 'bg-sky-100 text-sky-900',
  },
  DELIVERING: {
    label: 'Đang đi giao',
    cls: 'bg-indigo-100 text-indigo-900',
  },
  DELIVERED: {
    label: 'Giao thành công',
    cls: 'bg-emerald-100 text-emerald-900',
  },
  FAILED: {
    label: 'Giao thất bại',
    cls: 'bg-red-100 text-red-900',
  },
};

export default function ShipperView() {
  const { user } = useApp();
  const [shipments, setShipments] = useState<ShipmentRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<
    'WAITING_PICKUP' | 'IN_TRANSIT' | 'HISTORY'
  >('WAITING_PICKUP');
  const [failedOpenId, setFailedOpenId] = useState<number | null>(null);
  const [failedReasonMap, setFailedReasonMap] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const loadShipments = useCallback(async () => {
    try {
      const res = await apiFetch<{ shipments: ShipmentRecord[] }>('/api/shipments');
      setShipments(res.shipments || []);
    } catch (err) {
      console.error(err);
    }
  }, []);

  useEffect(() => {
    if (user && ['SHIPPER', 'SHOP_MANAGER', 'ADMIN'].includes(user.role)) {
      loadShipments();
    }
  }, [user, loadShipments]);

  const updateStatus = async (
    s: ShipmentRecord,
    nextStatus: 'PICKED_UP' | 'DELIVERING' | 'DELIVERED' | 'FAILED',
    reason?: string
  ) => {
    if (nextStatus === 'FAILED' && !reason?.trim()) {
      setFeedback({
        type: 'err',
        text: 'Vui lòng nhập lý do giao thất bại (VD: Khách hẹn lại, không liên lạc được).',
      });
      return;
    }
    setBusyId(s.id);
    setFeedback(null);
    try {
      const res = await apiFetch<{ message: string }>(`/api/shipments/${s.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: nextStatus,
          is_cod_collected:
            nextStatus === 'DELIVERED' ? Number(s.cod_amount) > 0 : undefined,
          failure_reason: reason?.trim() || undefined,
        }),
      });
      setFailedOpenId(null);
      setFeedback({ type: 'ok', text: res.message });
      await loadShipments();
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    } finally {
      setBusyId(null);
    }
  };

  const counts = useMemo(() => {
    let waiting = 0;
    let transit = 0;
    let history = 0;
    let collectedCod = 0;
    for (const s of shipments) {
      if (s.status === 'WAITING_PICKUP') waiting += 1;
      else if (s.status === 'PICKED_UP' || s.status === 'DELIVERING') transit += 1;
      else history += 1;
      if (s.is_cod_collected) collectedCod += Number(s.cod_amount || 0);
    }
    return { waiting, transit, history, collectedCod };
  }, [shipments]);

  const filteredShipments = useMemo(() => {
    return shipments.filter((s) => {
      if (statusFilter === 'WAITING_PICKUP') return s.status === 'WAITING_PICKUP';
      if (statusFilter === 'IN_TRANSIT')
        return s.status === 'PICKED_UP' || s.status === 'DELIVERING';
      return s.status === 'DELIVERED' || s.status === 'FAILED';
    });
  }, [shipments, statusFilter]);

  return (
    <RoleGate
      allowedRoles={['SHIPPER', 'SHOP_MANAGER', 'ADMIN']}
      pageTitle="Cổng Giao Vận Shipper Lạc Việt"
      pageSubtitle="Vui lòng đăng nhập bằng tài khoản Giao vận hoặc Quản lý cửa hàng."
    >
      <div className="mx-auto max-w-4xl space-y-4">
        {/* Compact Shipper Header */}
        <div className="rounded-3xl bg-gradient-to-br from-lac-crimson to-[#601811] p-5 text-lac-cream shadow-md">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
                <Truck className="h-4 w-4 text-lac-gold" />
                Giao Nhận &amp; Vận Chuyển
              </div>
              <h1 className="mt-1 font-serif text-2xl font-bold">
                Vận Đơn &amp; Thu Hộ COD
              </h1>
            </div>
            <div className="rounded-2xl bg-black/20 px-4 py-2.5 text-right">
              <div className="text-[11px] text-amber-200">Tiền COD đã thu hộ</div>
              <div className="font-serif text-xl font-bold text-lac-gold">
                {formatVnd(counts.collectedCod)}
              </div>
            </div>
          </div>

          {/* 3 Big Thumb-Friendly Filter Pills */}
          <div className="mt-4 grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setStatusFilter('WAITING_PICKUP')}
              className={`rounded-2xl px-2 py-3 text-center text-xs font-bold transition ${
                statusFilter === 'WAITING_PICKUP'
                  ? 'bg-lac-gold text-lac-ink shadow'
                  : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              <div>Chờ lấy tại shop</div>
              <div className="mt-0.5 text-sm">({counts.waiting})</div>
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('IN_TRANSIT')}
              className={`rounded-2xl px-2 py-3 text-center text-xs font-bold transition ${
                statusFilter === 'IN_TRANSIT'
                  ? 'bg-lac-gold text-lac-ink shadow'
                  : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              <div>Đang đi giao</div>
              <div className="mt-0.5 text-sm">({counts.transit})</div>
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('HISTORY')}
              className={`rounded-2xl px-2 py-3 text-center text-xs font-bold transition ${
                statusFilter === 'HISTORY'
                  ? 'bg-lac-gold text-lac-ink shadow'
                  : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              <div>Hoàn thành / Lỗi</div>
              <div className="mt-0.5 text-sm">({counts.history})</div>
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`flex items-center gap-2 rounded-2xl border p-4 text-xs font-semibold ${
              feedback.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-red-200 bg-red-50 text-red-900'
            }`}
          >
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Thumb-Friendly Shipment Cards */}
        {filteredShipments.length === 0 ? (
          <div className="card-lac p-12 text-center text-sm text-stone-500">
            <Package className="mx-auto mb-2 h-9 w-9 text-stone-300" />
            Không có vận đơn nào ở mục này.
          </div>
        ) : (
          <div className="space-y-4">
            {filteredShipments.map((s) => {
              const refMeta = REF_TYPE_META[s.reference_type] || REF_TYPE_META.ORDER;
              const stMeta = STATUS_META[s.status] || STATUS_META.WAITING_PICKUP;
              const hasCod = Number(s.cod_amount || 0) > 0;
              const isDone = s.status === 'DELIVERED' || s.status === 'FAILED';

              return (
                <div
                  key={s.id}
                  className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm"
                >
                  {/* Top Badges */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-base font-extrabold text-lac-crimson">
                        {s.tracking_code}
                      </span>
                      {s.reference_code && (
                        <span className="ml-2 font-mono text-xs text-stone-500">
                          ({s.reference_code})
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${refMeta.cls}`}
                      >
                        {refMeta.label}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${stMeta.cls}`}
                      >
                        {stMeta.label}
                      </span>
                    </div>
                  </div>

                  {/* Recipient & Address */}
                  <div className="mt-3 space-y-2 border-t border-stone-100 pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-base font-bold text-lac-ink">
                        {s.recipient_name}
                      </div>
                      <a
                        href={`tel:${s.recipient_phone}`}
                        className="inline-flex items-center gap-1.5 rounded-full bg-lac-sand px-3.5 py-1.5 text-xs font-bold text-lac-crimson"
                      >
                        <Phone className="h-3.5 w-3.5" />
                        {s.recipient_phone}
                      </a>
                    </div>
                    <div className="flex items-start gap-2 text-sm text-stone-700">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-lac-crimson" />
                      <span>{s.address}</span>
                    </div>
                  </div>

                  {/* Prominent COD Box */}
                  <div
                    className={`mt-4 flex items-center justify-between rounded-2xl border p-4 ${
                      hasCod && !s.is_cod_collected
                        ? 'border-amber-300 bg-amber-50'
                        : 'border-stone-200 bg-lac-cream/80'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <Coins className="h-5 w-5 text-lac-crimson" />
                      <div>
                        <div className="text-[11px] font-semibold uppercase text-stone-500">
                          Số tiền cần thu hộ (COD)
                        </div>
                        <div className="text-xs font-medium text-stone-600">
                          {hasCod
                            ? s.is_cod_collected
                              ? 'Đã thu tiền thành công'
                              : 'Thu tiền mặt từ khách khi giao'
                            : 'Đơn đã thanh toán trước (0đ)'}
                        </div>
                      </div>
                    </div>
                    <div className="font-serif text-xl font-extrabold text-lac-crimson">
                      {formatVnd(s.cod_amount)}
                    </div>
                  </div>

                  <div className="mt-2 text-[11px] text-stone-400">
                    Cập nhật gần nhất: {formatDateTime(s.updated_at)}
                  </div>

                  {/* Large Thumb-Friendly Action Buttons */}
                  {!isDone && (
                    <div className="mt-4 space-y-2.5 border-t border-stone-100 pt-4">
                      {s.status === 'WAITING_PICKUP' && (
                        <button
                          type="button"
                          disabled={busyId === s.id}
                          onClick={() => updateStatus(s, 'PICKED_UP')}
                          className="w-full rounded-2xl bg-lac-ink py-3.5 text-sm font-bold text-white shadow transition active:scale-[0.99] disabled:opacity-50"
                        >
                          Đã lấy hàng tại shop
                        </button>
                      )}

                      {(s.status === 'WAITING_PICKUP' || s.status === 'PICKED_UP') && (
                        <button
                          type="button"
                          disabled={busyId === s.id}
                          onClick={() => updateStatus(s, 'DELIVERING')}
                          className="w-full rounded-2xl bg-amber-600 py-3.5 text-sm font-bold text-white shadow transition active:scale-[0.99] disabled:opacity-50"
                        >
                          Bắt đầu đi giao hàng
                        </button>
                      )}

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <button
                          type="button"
                          disabled={busyId === s.id}
                          onClick={() => updateStatus(s, 'DELIVERED')}
                          className="w-full rounded-2xl bg-lac-jade py-3.5 text-sm font-bold text-white shadow transition active:scale-[0.99] disabled:opacity-50"
                        >
                          Giao thành công &amp; Đã thu tiền
                        </button>
                        <button
                          type="button"
                          disabled={busyId === s.id}
                          onClick={() =>
                            setFailedOpenId((cur) => (cur === s.id ? null : s.id))
                          }
                          className="w-full rounded-2xl border-2 border-red-300 bg-white py-3.5 text-sm font-bold text-red-700 transition hover:bg-red-50 disabled:opacity-50"
                        >
                          Giao thất bại
                        </button>
                      </div>

                      {failedOpenId === s.id && (
                        <div className="space-y-2 rounded-2xl border border-red-200 bg-red-50/70 p-3.5">
                          <label className="text-xs font-bold text-red-900">
                            Nhập lý do giao thất bại *
                          </label>
                          <input
                            value={failedReasonMap[s.id] ?? ''}
                            onChange={(e) =>
                              setFailedReasonMap((prev) => ({
                                ...prev,
                                [s.id]: e.target.value,
                              }))
                            }
                            placeholder="VD: Khách không nghe máy / Hẹn giao lại ngày mai..."
                            className="input-lac text-xs"
                          />
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                updateStatus(s, 'FAILED', failedReasonMap[s.id])
                              }
                              className="flex-1 rounded-xl bg-red-700 py-2.5 text-xs font-bold text-white"
                            >
                              <XCircle className="mr-1 inline h-3.5 w-3.5" />
                              Xác nhận Giao thất bại
                            </button>
                            <button
                              type="button"
                              onClick={() => setFailedOpenId(null)}
                              className="rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-xs font-semibold"
                            >
                              Hủy
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </RoleGate>
  );
}
