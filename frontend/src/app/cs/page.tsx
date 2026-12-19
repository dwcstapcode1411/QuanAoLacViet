'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  Phone,
  Plus,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import RoleGate from '@/components/RoleGate';
import { useApp } from '@/context/AppContext';
import { apiFetch } from '@/lib/api';
import {
  BODY_SHAPE_LABEL,
  CS_CATEGORY_LABEL,
  formatDateOnly,
  formatDateTime,
  formatVnd,
  TICKET_STATUS_LABEL,
  TIER_LABEL,
  UNDERTONE_LABEL,
} from '@/lib/format';
import {
  CsTicketRecord,
  CustomerProfile,
  LoyaltyTier,
  RentalRecord,
} from '@/types';

interface OverdueRentalRow extends RentalRecord {
  is_overdue: boolean;
  days_past_due: number;
  estimated_penalty: number;
  reminder_priority: 'URGENT_OVERDUE' | 'DUE_SOON';
}

interface LookedUpCustomer {
  id: number;
  full_name: string;
  email: string;
  phone: string;
  loyalty: {
    member_code: string;
    points_balance: number;
    total_spent: number;
    tier: LoyaltyTier;
  } | null;
  profile: CustomerProfile | null;
}

export default function CsPage() {
  const { user } = useApp();
  const isAuthorized = Boolean(
    user && ['CS_STAFF', 'SHOP_MANAGER', 'ADMIN'].includes(user.role)
  );

  const [tickets, setTickets] = useState<CsTicketRecord[]>([]);
  const [overdueRentals, setOverdueRentals] = useState<OverdueRentalRow[]>([]);
  const [latePenaltyPerDay, setLatePenaltyPerDay] = useState(50000);

  // Member lookup bar state
  const [lookupQuery, setLookupQuery] = useState('');
  const [foundMember, setFoundMember] = useState<LookedUpCustomer | null>(null);

  // Filters for tickets
  const [filterCategory, setFilterCategory] = useState<string>('ALL');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');

  // Create ticket form
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [refCode, setRefCode] = useState('');
  const [category, setCategory] = useState<
    'FITTING_BOOKING' | 'RETURN_REMINDER' | 'COMPLAINT' | 'CONSULTATION'
  >('CONSULTATION');
  const [notes, setNotes] = useState('');

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const loadData = useCallback(async () => {
    if (!isAuthorized) return;
    try {
      const [csRes, overdueRes] = await Promise.all([
        apiFetch<{ tickets: CsTicketRecord[] }>('/api/cs/tickets'),
        apiFetch<{ late_penalty_per_day: number; rentals: OverdueRentalRow[] }>(
          '/api/cs/overdue-rentals?days=5'
        ),
      ]);
      setTickets(csRes.tickets || []);
      setOverdueRentals(overdueRes.rentals || []);
      if (overdueRes.late_penalty_per_day) {
        setLatePenaltyPerDay(Number(overdueRes.late_penalty_per_day));
      }
    } catch (err) {
      console.error(err);
    }
  }, [isAuthorized]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleLookupCustomer = async (qOverride?: string) => {
    const clean = (qOverride ?? lookupQuery).trim();
    if (!clean) return;
    setFeedback(null);
    try {
      const isCode = clean.toUpperCase().startsWith('LV-');
      const isPhone = /^0?\d{8,12}$/.test(clean);
      const qs = isCode
        ? `member_code=${encodeURIComponent(clean.toUpperCase())}`
        : isPhone
        ? `phone=${encodeURIComponent(clean)}`
        : `q=${encodeURIComponent(clean)}`;

      const res = await apiFetch<{
        customer: { id: number; full_name: string; email: string; phone: string };
        loyalty: LookedUpCustomer['loyalty'];
        profile: CustomerProfile | null;
      }>(`/api/loyalty/lookup?${qs}`);

      setFoundMember({
        id: res.customer.id,
        full_name: res.customer.full_name,
        email: res.customer.email,
        phone: res.customer.phone,
        loyalty: res.loyalty,
        profile: res.profile,
      });
    } catch (err) {
      setFoundMember(null);
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/cs/tickets', {
        method: 'POST',
        body: JSON.stringify({
          customer_name: custName,
          customer_phone: custPhone,
          reference_code: refCode || undefined,
          category,
          notes,
        }),
      });
      setCustName('');
      setCustPhone('');
      setRefCode('');
      setNotes('');
      setFeedback({ type: 'ok', text: res.message });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  };

  const handleUpdateTicket = async (
    id: number,
    status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED'
  ) => {
    setFeedback(null);
    try {
      const res = await apiFetch<{ message: string }>(`/api/cs/tickets/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, assign_to_me: true }),
      });
      setFeedback({ type: 'ok', text: res.message });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  };

  const handleRecordReminder = async (r: OverdueRentalRow) => {
    setFeedback(null);
    try {
      const existing = tickets.find(
        (t) =>
          t.category === 'RETURN_REMINDER' &&
          t.reference_code === r.rental_code &&
          t.status !== 'RESOLVED'
      );

      if (existing) {
        await apiFetch(`/api/cs/tickets/${existing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            status: 'IN_PROGRESS',
            assign_to_me: true,
            notes: `${existing.notes || ''}\n[CSKH ${formatDateTime(
              new Date().toISOString()
            )}]: Đã gọi nhắc khách trả đồ ${r.rental_code}.`,
          }),
        });
        setFeedback({
          type: 'ok',
          text: `Đã cập nhật lịch sử gọi nhắc vào phiếu ${existing.ticket_code}.`,
        });
      } else {
        const res = await apiFetch<{ message: string }>('/api/cs/tickets', {
          method: 'POST',
          body: JSON.stringify({
            customer_name: r.customer_name,
            customer_phone: r.customer_phone,
            reference_code: r.rental_code,
            category: 'RETURN_REMINDER',
            notes: `Đã gọi nhắc khách ${r.customer_name} (${r.customer_phone}) trả hợp đồng ${r.rental_code} (hạn ${formatDateOnly(
              r.end_date
            )}${
              r.days_past_due > 0
                ? `, trễ ${r.days_past_due} ngày, phí phạt dự kiến ${formatVnd(
                    r.estimated_penalty
                  )}`
                : ''
            }).`,
          }),
        });
        setFeedback({ type: 'ok', text: res.message });
      }
      await loadData();
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  };

  const filteredTickets = useMemo(() => {
    return tickets.filter((t) => {
      if (filterCategory !== 'ALL' && t.category !== filterCategory) return false;
      if (filterStatus !== 'ALL' && t.status !== filterStatus) return false;
      return true;
    });
  }, [tickets, filterCategory, filterStatus]);

  return (
    <RoleGate
      allowedRoles={['CS_STAFF', 'SHOP_MANAGER', 'ADMIN']}
      pageTitle="Chăm Sóc Khách Hàng & Lịch Hẹn Thử Đồ"
      pageSubtitle="Vui lòng đăng nhập bằng tài khoản Chăm sóc khách hàng hoặc Quản lý."
    >
      <div className="space-y-6">
        {/* Header + Member Quick Lookup Bar */}
        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm space-y-4">
          <div>
            <h1 className="font-serif text-2xl font-bold text-lac-crimson sm:text-3xl">
              Trung Tâm Chăm Sóc Khách Hàng (CSKH)
            </h1>
            <p className="mt-1 text-xs text-stone-500">
              Tra cứu nhanh hồ sơ thành viên, gọi nhắc đơn thuê sắp đến hạn/quá hạn và xử lý ticket thử đồ / khiếu nại / tư vấn.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-stone-100 pt-4">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-lac-crimson" />
              <input
                value={lookupQuery}
                onChange={(e) => setLookupQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleLookupCustomer();
                  }
                }}
                placeholder="Tra cứu nhanh thẻ thành viên: SĐT, Mã thẻ LV-... hoặc Tên..."
                className="input-lac pl-9 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={() => handleLookupCustomer()}
              className="btn-primary text-xs"
            >
              Tra cứu khách hàng
            </button>
          </div>

          {foundMember && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <UserCheck className="h-4 w-4 text-emerald-700" />
                  <strong className="text-sm text-lac-ink">{foundMember.full_name}</strong>
                  <span className="font-mono text-stone-600">{foundMember.phone}</span>
                  {foundMember.loyalty && (
                    <>
                      <span className="font-mono font-bold text-lac-crimson">
                        {foundMember.loyalty.member_code}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                          TIER_LABEL[foundMember.loyalty.tier].badgeClass
                        }`}
                      >
                        {TIER_LABEL[foundMember.loyalty.tier].label}
                      </span>
                      <span className="font-bold text-emerald-800">
                        {foundMember.loyalty.points_balance} điểm
                      </span>
                    </>
                  )}
                </div>
                {foundMember.profile && (
                  <div className="flex flex-wrap gap-3 text-[11px] text-stone-600">
                    {foundMember.profile.height_cm && (
                      <span>
                        Số đo: {foundMember.profile.height_cm}cm / {foundMember.profile.weight_kg}kg
                      </span>
                    )}
                    {foundMember.profile.preferred_size && (
                      <span>
                        Size chuẩn: <strong>{foundMember.profile.preferred_size}</strong>
                      </span>
                    )}
                    {foundMember.profile.skin_undertone && (
                      <span>{UNDERTONE_LABEL[foundMember.profile.skin_undertone]}</span>
                    )}
                    {foundMember.profile.body_shape && (
                      <span>{BODY_SHAPE_LABEL[foundMember.profile.body_shape]}</span>
                    )}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCustName(foundMember.full_name);
                    setCustPhone(foundMember.phone);
                  }}
                  className="btn-outline px-3 py-1.5 text-[11px]"
                >
                  Điền vào form Ticket
                </button>
                <button
                  type="button"
                  onClick={() => setFoundMember(null)}
                  className="p-1 text-stone-500 hover:text-red-600"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </div>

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

        {/* Overdue / Due-soon Rental Alert Panel */}
        <div className="rounded-3xl border-2 border-amber-300 bg-amber-50/70 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-serif text-lg font-bold text-amber-950">
              <BellRing className="h-5 w-5 text-lac-crimson" />
              Cảnh Báo Đơn Thuê Sắp Đến Hạn / Quá Hạn ({overdueRentals.length})
            </h2>
            <span className="text-xs font-semibold text-amber-900">
              Phí phạt trễ hạn cấu hình: {formatVnd(latePenaltyPerDay)}/ngày
            </span>
          </div>

          {overdueRentals.length === 0 ? (
            <p className="mt-2 text-xs text-stone-600">
              Hiện không có đơn thuê nào sắp đến hạn (trong 5 ngày) hoặc quá hạn trả đồ.
            </p>
          ) : (
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              {overdueRentals.map((r) => (
                <div
                  key={r.id}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-white p-4 text-xs shadow-sm ${
                    r.is_overdue ? 'border-red-300' : 'border-amber-200'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-lac-crimson">
                        {r.rental_code}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          r.is_overdue
                            ? 'bg-red-100 text-red-800'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {r.days_past_due > 0
                          ? `QUÁ HẠN ${r.days_past_due} NGÀY`
                          : r.days_past_due === 0
                          ? 'ĐẾN HẠN HÔM NAY'
                          : `Còn ${Math.abs(r.days_past_due)} ngày`}
                      </span>
                    </div>
                    <div className="font-bold text-lac-ink">{r.customer_name}</div>
                    <div className="flex items-center gap-1.5 font-semibold text-stone-600">
                      <Phone className="h-3.5 w-3.5 text-lac-crimson" />
                      {r.customer_phone}
                    </div>
                    <div className="text-stone-600">
                      Hạn trả: <strong>{formatDateOnly(r.end_date)}</strong> • Phí phạt dự kiến:{' '}
                      <strong className={r.estimated_penalty > 0 ? 'text-red-700' : ''}>
                        {formatVnd(r.estimated_penalty)}
                      </strong>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRecordReminder(r)}
                    className="btn-primary shrink-0 px-3.5 py-2 text-xs"
                  >
                    Ghi nhận đã gọi nhắc
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Ticket Management */}
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleCreate}
            className="card-lac h-fit space-y-3 p-6 lg:col-span-4"
          >
            <h2 className="flex items-center gap-2 font-serif text-lg font-bold text-lac-crimson">
              <Plus className="h-5 w-5" />
              Tạo Ticket Hỗ Trợ Mới
            </h2>
            <input
              required
              value={custName}
              onChange={(e) => setCustName(e.target.value)}
              placeholder="Họ tên khách hàng *"
              className="input-lac text-xs"
            />
            <input
              required
              value={custPhone}
              onChange={(e) => setCustPhone(e.target.value)}
              placeholder="Số điện thoại *"
              className="input-lac text-xs"
            />
            <input
              value={refCode}
              onChange={(e) => setRefCode(e.target.value)}
              placeholder="Mã đơn / thuê / QR sản phẩm (nếu có)"
              className="input-lac text-xs"
            />
            <select
              value={category}
              onChange={(e) =>
                setCategory(
                  e.target.value as
                    | 'FITTING_BOOKING'
                    | 'RETURN_REMINDER'
                    | 'COMPLAINT'
                    | 'CONSULTATION'
                )
              }
              className="input-lac text-xs"
            >
              <option value="CONSULTATION">Tư vấn trang phục</option>
              <option value="FITTING_BOOKING">Đặt lịch thử đồ</option>
              <option value="RETURN_REMINDER">Nhắc hạn trả thuê</option>
              <option value="COMPLAINT">Khiếu nại / Đổi trả</option>
            </select>
            <textarea
              required
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Nội dung chi tiết cần hỗ trợ..."
              className="input-lac text-xs"
            />
            <button type="submit" className="btn-primary w-full py-2.5 text-xs">
              Lưu Ticket Hỗ Trợ
            </button>
          </form>

          <div className="card-lac space-y-4 p-6 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-3">
              <h2 className="font-serif text-lg font-bold text-lac-crimson">
                Quản Lý Ticket Hỗ Trợ ({filteredTickets.length}/{tickets.length})
              </h2>
              <div className="flex flex-wrap gap-2 text-xs">
                <select
                  value={filterCategory}
                  onChange={(e) => setFilterCategory(e.target.value)}
                  className="input-lac py-1.5 text-xs"
                >
                  <option value="ALL">Tất cả phân loại</option>
                  <option value="FITTING_BOOKING">Đặt lịch thử đồ</option>
                  <option value="RETURN_REMINDER">Nhắc hạn trả</option>
                  <option value="COMPLAINT">Khiếu nại</option>
                  <option value="CONSULTATION">Tư vấn</option>
                </select>
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="input-lac py-1.5 text-xs"
                >
                  <option value="ALL">Tất cả trạng thái</option>
                  <option value="OPEN">Chờ tiếp nhận</option>
                  <option value="IN_PROGRESS">Đang xử lý</option>
                  <option value="RESOLVED">Đã hoàn tất</option>
                </select>
              </div>
            </div>

            {filteredTickets.length === 0 ? (
              <p className="py-8 text-center text-sm text-stone-500">
                Không có ticket nào khớp bộ lọc.
              </p>
            ) : (
              <div className="space-y-3">
                {filteredTickets.map((t) => (
                  <div
                    key={t.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 p-4 text-xs"
                  >
                    <div className="space-y-1 flex-1 min-w-[240px]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-lac-crimson">
                          {t.ticket_code}
                        </span>
                        <span className="rounded-full bg-lac-sand px-2.5 py-0.5 text-[10px] font-bold text-lac-crimson">
                          {CS_CATEGORY_LABEL[t.category] || t.category}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            t.status === 'RESOLVED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : t.status === 'IN_PROGRESS'
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-sky-100 text-sky-900'
                          }`}
                        >
                          {TICKET_STATUS_LABEL[t.status] || t.status}
                        </span>
                        {t.reference_code && (
                          <span className="font-mono text-[11px] text-stone-500">
                            Ref: {t.reference_code}
                          </span>
                        )}
                      </div>
                      <div className="font-bold text-lac-ink">
                        {t.customer_name} • {t.customer_phone}
                      </div>
                      <div className="whitespace-pre-line text-stone-700">{t.notes}</div>
                      <div className="text-[11px] text-stone-400">
                        Tạo lúc: {formatDateTime(t.created_at)}
                        {t.assigned_to_name && ` • Phụ trách: ${t.assigned_to_name}`}
                      </div>
                    </div>

                    {t.status !== 'RESOLVED' && (
                      <div className="flex gap-2">
                        {t.status === 'OPEN' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateTicket(t.id, 'IN_PROGRESS')}
                            className="rounded-xl bg-amber-500 px-3 py-2 text-[11px] font-bold text-white"
                          >
                            Tiếp nhận xử lý
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleUpdateTicket(t.id, 'RESOLVED')}
                          className="rounded-xl bg-lac-jade px-3 py-2 text-[11px] font-bold text-white"
                        >
                          Đánh dấu hoàn tất
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </RoleGate>
  );
}
