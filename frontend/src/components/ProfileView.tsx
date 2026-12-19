'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Award,
  Camera,
  CheckCircle2,
  CreditCard,
  Headset,
  History,
  KeyRound,
  LayoutDashboard,
  Ruler,
  ShieldCheck,
  Sparkles,
  Trash2,
  Truck,
  Upload,
  UserPlus,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { apiFetch } from '@/lib/api';
import { compressImageFileToDataUrl } from '@/lib/imageUtils';
import {
  BODY_SHAPE_LABEL,
  CS_CATEGORY_LABEL,
  formatDateTime,
  formatVnd,
  ROLE_INFO,
  TICKET_STATUS_LABEL,
  TIER_LABEL,
  UNDERTONE_LABEL,
} from '@/lib/format';
import {
  BodyShape,
  CsTicketRecord,
  Gender,
  LoyaltyAccount,
  LoyaltyTier,
  OrderRecord,
  PointTransaction,
  RentalRecord,
  SkinUndertone,
} from '@/types';
import QrCodeBox from '@/components/QrCodeBox';
import OrderTrackingList from '@/components/OrderTrackingList';

const CARD_TIER_THEME: Record<
  LoyaltyTier,
  {
    wrapper: string;
    pill: string;
    accentText: string;
    privilege: string;
  }
> = {
  BRONZE: {
    wrapper:
      'border-2 border-amber-700/70 bg-gradient-to-br from-[#783E1B] via-[#572B12] to-[#361A09] text-amber-50',
    pill: 'bg-amber-200/20 text-amber-200 border border-amber-400/40',
    accentText: 'text-amber-300',
    privilege: 'Tích điểm x1.0 • Đổi 1 điểm = 500đ',
  },
  SILVER: {
    wrapper:
      'border-2 border-slate-300 bg-gradient-to-br from-[#475569] via-[#334155] to-[#1E293B] text-slate-50',
    pill: 'bg-slate-200/20 text-slate-100 border border-slate-300/50',
    accentText: 'text-slate-200',
    privilege: 'Hệ số điểm x1.2 • Ưu tiên thử đồ & tích điểm nhanh',
  },
  GOLD: {
    wrapper:
      'border-2 border-lac-gold bg-gradient-to-br from-lac-crimson via-[#6A1D16] to-[#8E6D13] text-amber-50 shadow-xl shadow-amber-900/20',
    pill: 'bg-lac-gold/25 text-amber-100 border border-lac-gold/70',
    accentText: 'text-amber-200',
    privilege: 'Hệ số điểm x1.5 • Miễn 100% tiền cọc khi thuê trang phục',
  },
};

export default function ProfileView() {
  const { user, authLoading, login, register, refreshUser } = useApp();

  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [activeTab, setActiveTab] = useState<
    'points' | 'journey' | 'profile' | 'tickets'
  >('points');
  const [liveLoyalty, setLiveLoyalty] = useState<LoyaltyAccount | null>(null);
  const [transactions, setTransactions] = useState<PointTransaction[]>([]);
  const [tierMeta, setTierMeta] = useState<{
    earn_step_vnd: number;
    redeem_value_vnd: number;
    silver_threshold: number;
    gold_threshold: number;
    next_tier: string | null;
    remaining_to_next_tier: number;
  }>({
    earn_step_vnd: 10000,
    redeem_value_vnd: 500,
    silver_threshold: 1500000,
    gold_threshold: 4000000,
    next_tier: 'GOLD',
    remaining_to_next_tier: 0,
  });

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [rentals, setRentals] = useState<RentalRecord[]>([]);
  const [tickets, setTickets] = useState<CsTicketRecord[]>([]);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const [csCategory, setCsCategory] = useState<'CONSULTATION' | 'COMPLAINT'>('CONSULTATION');
  const [csNotes, setCsNotes] = useState('');

  const [pGender, setPGender] = useState<Gender>('FEMALE');
  const [pHeight, setPHeight] = useState(162);
  const [pWeight, setPWeight] = useState(51);
  const [pUndertone, setPUndertone] = useState<SkinUndertone>('WARM');
  const [pBodyShape, setPBodyShape] = useState<BodyShape>('HOURGLASS');
  const [pSize, setPSize] = useState('M');
  const [savedPhotos, setSavedPhotos] = useState<string[]>([]);
  const [photoBusy, setPhotoBusy] = useState(false);

  const loadMemberData = useCallback(async () => {
    if (!user) return;
    try {
      const [loyRes, ordRes, rntRes, csRes] = await Promise.all([
        apiFetch<{
          account: LoyaltyAccount | null;
          profile?: { saved_tryon_photos?: string[] } | null;
          saved_tryon_photos?: string[];
          transactions: PointTransaction[];
          rules: {
            earn_step_vnd: number;
            redeem_value_vnd: number;
            silver_threshold: number;
            gold_threshold: number;
            next_tier: string | null;
            remaining_to_next_tier: number;
          };
        }>('/api/loyalty/me'),
        apiFetch<{ orders: OrderRecord[] }>('/api/orders'),
        apiFetch<{ rentals: RentalRecord[] }>('/api/rentals'),
        apiFetch<{ tickets: CsTicketRecord[] }>('/api/cs/tickets'),
      ]);
      setLiveLoyalty(loyRes.account || user.loyalty);
      setTransactions(loyRes.transactions || []);
      const photos =
        loyRes.saved_tryon_photos ||
        loyRes.profile?.saved_tryon_photos ||
        user.profile?.saved_tryon_photos ||
        [];
      setSavedPhotos(Array.isArray(photos) ? photos : []);
      if (loyRes.rules) {
        setTierMeta({
          earn_step_vnd: Number(loyRes.rules.earn_step_vnd || 10000),
          redeem_value_vnd: Number(loyRes.rules.redeem_value_vnd || 500),
          silver_threshold: Number(loyRes.rules.silver_threshold || 1500000),
          gold_threshold: Number(loyRes.rules.gold_threshold || 4000000),
          next_tier: loyRes.rules.next_tier,
          remaining_to_next_tier: Number(loyRes.rules.remaining_to_next_tier || 0),
        });
      }
      setOrders(ordRes.orders || []);
      setRentals(rntRes.rentals || []);
      setTickets(csRes.tickets || []);
    } catch (err) {
      console.error(err);
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      setLiveLoyalty(user.loyalty);
      loadMemberData();
      if (user.profile) {
        if (user.profile.gender) setPGender(user.profile.gender);
        if (user.profile.height_cm) setPHeight(Number(user.profile.height_cm));
        if (user.profile.weight_kg) setPWeight(Number(user.profile.weight_kg));
        if (user.profile.skin_undertone) setPUndertone(user.profile.skin_undertone);
        if (user.profile.body_shape) setPBodyShape(user.profile.body_shape);
        if (user.profile.preferred_size) setPSize(user.profile.preferred_size);
        if (Array.isArray(user.profile.saved_tryon_photos)) {
          setSavedPhotos(user.profile.saved_tryon_photos);
        }
      }
    }
  }, [user, loadMemberData]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      if (authMode === 'login') {
        await login(email, password);
      } else {
        await register({ full_name: fullName, email, phone, password });
      }
    } catch (err) {
      setAuthError((err as Error).message);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusNote(null);
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({
          gender: pGender,
          height_cm: Number(pHeight),
          weight_kg: Number(pWeight),
          skin_undertone: pUndertone,
          body_shape: pBodyShape,
          preferred_size: pSize,
          saved_tryon_photos: savedPhotos,
        }),
      });
      await refreshUser();
      setStatusNote('Đã lưu cập nhật hồ sơ số đo, tông da & thư viện ảnh thử đồ AI.');
    } catch (err) {
      setStatusNote((err as Error).message);
    }
  };

  const handleUploadProfilePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (savedPhotos.length >= 4) {
      setStatusNote('Thư viện ảnh Thử đồ AI lưu tối đa 4 ảnh. Vui lòng xóa bớt trước khi thêm.');
      return;
    }
    setPhotoBusy(true);
    setStatusNote(null);
    try {
      const compressed = await compressImageFileToDataUrl(file, 720, 0.82);
      const nextPhotos = [compressed, ...savedPhotos.filter((p) => p !== compressed)].slice(0, 4);
      setSavedPhotos(nextPhotos);
      await apiFetch('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({
          gender: pGender,
          height_cm: Number(pHeight),
          weight_kg: Number(pWeight),
          skin_undertone: pUndertone,
          body_shape: pBodyShape,
          preferred_size: pSize,
          saved_tryon_photos: nextPhotos,
        }),
      });
      await refreshUser();
      setStatusNote('Đã thêm ảnh mới vào Thư viện ảnh Thử đồ AI cá nhân.');
    } catch (err) {
      setStatusNote((err as Error).message);
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleDeleteProfilePhoto = async (idx: number) => {
    setPhotoBusy(true);
    setStatusNote(null);
    try {
      const nextPhotos = savedPhotos.filter((_, i) => i !== idx);
      setSavedPhotos(nextPhotos);
      await apiFetch('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({
          gender: pGender,
          height_cm: Number(pHeight),
          weight_kg: Number(pWeight),
          skin_undertone: pUndertone,
          body_shape: pBodyShape,
          preferred_size: pSize,
          saved_tryon_photos: nextPhotos,
        }),
      });
      await refreshUser();
      setStatusNote('Đã xóa ảnh khỏi Thư viện ảnh Thử đồ AI.');
    } catch (err) {
      setStatusNote((err as Error).message);
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleCancelRental = async (rentalId: number) => {
    try {
      await apiFetch(`/api/rentals/${rentalId}/cancel`, { method: 'PATCH' });
      await loadMemberData();
      await refreshUser();
      setStatusNote('Đã hủy phiếu đặt thuê và hoàn điểm/tồn kho.');
    } catch (err) {
      setStatusNote((err as Error).message);
    }
  };

  const handleCreateSupportTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !csNotes.trim()) return;
    try {
      const res = await apiFetch<{ message: string }>('/api/cs/tickets', {
        method: 'POST',
        body: JSON.stringify({
          customer_name: user.full_name,
          customer_phone: user.phone,
          category: csCategory,
          notes: csNotes,
        }),
      });
      setCsNotes('');
      setStatusNote(res.message);
      await loadMemberData();
    } catch (err) {
      setStatusNote((err as Error).message);
    }
  };

  if (authLoading) {
    return (
      <div className="mx-auto max-w-4xl p-12 text-center text-sm text-stone-500">
        Đang kiểm tra phiên đăng nhập...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-8">
        <div className="card-lac p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-4">
            <div>
              <h1 className="font-serif text-2xl font-bold text-lac-crimson">
                {authMode === 'login'
                  ? 'Đăng Nhập Tài Khoản & Thẻ Thành Viên'
                  : 'Đăng Ký Thành Viên Mới (Tặng Thẻ Đồng)'}
              </h1>
              <p className="mt-0.5 text-xs text-stone-500">
                Đồng bộ điểm tích lũy, theo dõi hành trình Shipper và mở Không gian Làm việc nội bộ.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setAuthMode(authMode === 'login' ? 'register' : 'login');
                setAuthError(null);
              }}
              className="text-xs font-semibold text-lac-crimson underline"
            >
              {authMode === 'login'
                ? 'Chưa có thẻ? Đăng ký ngay'
                : 'Đã có tài khoản? Đăng nhập'}
            </button>
          </div>

          <form onSubmit={handleAuthSubmit} className="mt-5 space-y-4">
            {authMode === 'register' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label-lac">Họ và tên</label>
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Nguyễn Thị Mai"
                    className="input-lac"
                  />
                </div>
                <div>
                  <label className="label-lac">Số điện thoại</label>
                  <input
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="09xx xxx xxx"
                    className="input-lac"
                  />
                </div>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label-lac">Email</label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nhapemail@example.com"
                  className="input-lac"
                />
              </div>
              <div>
                <label className="label-lac">Mật khẩu</label>
                <input
                  required
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Nhập mật khẩu"
                  className="input-lac"
                />
              </div>
            </div>

            {authError && (
              <div className="rounded-xl bg-red-50 p-3 text-xs font-medium text-red-700">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={authBusy}
              className="btn-primary w-full py-3"
            >
              {authMode === 'login' ? (
                <>
                  <KeyRound className="h-4 w-4" /> Đăng nhập hệ thống
                </>
              ) : (
                <>
                  <UserPlus className="h-4 w-4" /> Tạo tài khoản &amp; Cấp thẻ QR Thành viên
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const loyalty = liveLoyalty || user.loyalty;
  const tier: LoyaltyTier = loyalty?.tier || 'BRONZE';
  const tierTheme = CARD_TIER_THEME[tier];
  const tierInfo = TIER_LABEL[tier];
  const roleInfo = ROLE_INFO[user.role];

  const totalSpent = Number(loyalty?.total_spent || 0);
  const goldThreshold = Number(tierMeta.gold_threshold || 4000000);
  const silverThreshold = Number(tierMeta.silver_threshold || 1500000);
  const progressPct = Math.min(100, Math.round((totalSpent / Math.max(1, goldThreshold)) * 100));

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      {/* Staff Workspace Banner */}
      {user.role !== 'CUSTOMER' && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-lac-gold/60 bg-gradient-to-r from-amber-50 to-lac-sand p-4 shadow-sm">
          <div>
            <div className="flex items-center gap-2">
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${roleInfo.badgeClass}`}>
                {roleInfo.label}
              </span>
              <span className="text-sm font-bold text-lac-crimson">
                Bạn đang đăng nhập bằng tài khoản nội bộ Lạc Việt
              </span>
            </div>
            <p className="mt-0.5 text-xs text-stone-600">
              Truy cập ngay phân hệ nghiệp vụ dành riêng cho vai trò của bạn.
            </p>
          </div>
          <Link href="/workspace" className="btn-primary text-xs">
            <LayoutDashboard className="h-4 w-4" />
            Vào Không gian Làm việc ({roleInfo.homePath})
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      {/* Electronic Member Card (Bronze / Silver / Gold) */}
      <section className={`overflow-hidden rounded-3xl p-6 shadow-lg sm:p-8 ${tierTheme.wrapper}`}>
        <div className="grid items-center gap-6 md:grid-cols-12">
          <div className="space-y-4 md:col-span-8">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${tierTheme.pill}`}>
                <Award className="h-3.5 w-3.5" />
                {tierInfo.label.toUpperCase()}
              </span>
              <span className="rounded-full bg-white/10 px-3 py-1 text-xs">
                Thẻ Thành Viên Điện Tử Quần Áo Lạc Việt
              </span>
            </div>

            <div>
              <h1 className="font-serif text-3xl font-bold tracking-wide">
                {user.full_name}
              </h1>
              <p className="mt-0.5 text-xs opacity-85">
                {user.email} • SĐT: {user.phone}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="rounded-2xl bg-black/20 p-3.5 backdrop-blur">
                <div className="text-[11px] opacity-80">Điểm tích lũy khả dụng</div>
                <div className={`mt-0.5 font-serif text-2xl font-bold ${tierTheme.accentText}`}>
                  {(loyalty?.points_balance ?? 0).toLocaleString('vi-VN')} điểm
                </div>
                <div className="text-[11px] opacity-80">
                  ≈ {formatVnd((loyalty?.points_balance ?? 0) * tierMeta.redeem_value_vnd)}
                </div>
              </div>
              <div className="rounded-2xl bg-black/20 p-3.5 backdrop-blur">
                <div className="text-[11px] opacity-80">Tổng chi tiêu tích lũy</div>
                <div className="mt-0.5 font-serif text-xl font-bold">
                  {formatVnd(totalSpent)}
                </div>
                <div className="text-[11px] opacity-80">Tự động xét nâng hạng</div>
              </div>
              <div className="col-span-2 rounded-2xl bg-black/20 p-3.5 backdrop-blur sm:col-span-1">
                <div className="text-[11px] opacity-80">Đặc quyền hiện tại</div>
                <div className="mt-1 text-xs font-semibold leading-snug">
                  {tierTheme.privilege}
                </div>
              </div>
            </div>

            {/* Tier Progress Bar */}
            <div className="rounded-2xl bg-black/20 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold">Tiến trình nâng hạng Thành viên</span>
                <span className={tierTheme.accentText}>
                  {tierMeta.next_tier
                    ? `Cần thêm ${formatVnd(tierMeta.remaining_to_next_tier)} để lên hạng ${
                        tierMeta.next_tier === 'GOLD'
                          ? 'Vàng'
                          : tierMeta.next_tier === 'SILVER'
                          ? 'Bạc'
                          : tierMeta.next_tier
                      }`
                    : 'Đã đạt hạng Vàng cao nhất (Miễn cọc thuê đồ)'}
                </span>
              </div>
              <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full rounded-full bg-lac-gold transition-all duration-500"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div className="mt-1.5 flex justify-between text-[11px] opacity-80">
                <span>Đồng (0đ)</span>
                <span>Bạc ({formatVnd(silverThreshold)})</span>
                <span>Vàng ({formatVnd(goldThreshold)})</span>
              </div>
            </div>
          </div>

          {/* Member QR Code */}
          <div className="flex flex-col items-center justify-center rounded-2xl bg-white/10 p-5 text-center backdrop-blur md:col-span-4">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider opacity-90">
              <CreditCard className="h-4 w-4" />
              Mã QR Tích Điểm POS
            </div>
            {loyalty?.member_code ? (
              <QrCodeBox
                value={loyalty.member_code}
                size={140}
                label={loyalty.member_code}
              />
            ) : (
              <div className="text-xs">Tài khoản nội bộ chưa kích hoạt thẻ cá nhân</div>
            )}
            <p className="mt-2.5 text-[11px] opacity-85">
              Đưa mã QR này cho thu ngân tại cửa hàng để tích/đổi điểm hoặc miễn cọc thuê đồ.
            </p>
          </div>
        </div>
      </section>

      {statusNote && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm font-medium text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
          {statusNote}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-stone-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('points')}
          className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            activeTab === 'points'
              ? 'bg-lac-crimson text-white shadow-sm'
              : 'bg-white text-stone-700 hover:bg-lac-sand'
          }`}
        >
          <History className="h-4 w-4" />
          Lịch sử điểm ({transactions.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('journey')}
          className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            activeTab === 'journey'
              ? 'bg-lac-crimson text-white shadow-sm'
              : 'bg-white text-stone-700 hover:bg-lac-sand'
          }`}
        >
          <Truck className="h-4 w-4" />
          Đơn mua, Phiếu thuê &amp; Hành trình Shipper ({orders.length + rentals.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('profile')}
          className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            activeTab === 'profile'
              ? 'bg-lac-crimson text-white shadow-sm'
              : 'bg-white text-stone-700 hover:bg-lac-sand'
          }`}
        >
          <Ruler className="h-4 w-4" />
          Số đo &amp; Tông da AI
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('tickets')}
          className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            activeTab === 'tickets'
              ? 'bg-lac-crimson text-white shadow-sm'
              : 'bg-white text-stone-700 hover:bg-lac-sand'
          }`}
        >
          <Headset className="h-4 w-4" />
          Yêu cầu CSKH ({tickets.length})
        </button>
      </div>

      {/* Tab 1: Points History */}
      {activeTab === 'points' && (
        <div className="card-lac overflow-hidden p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3">
            <h2 className="font-serif text-lg font-bold text-lac-crimson">
              Lịch Sử Giao Dịch Điểm Thành Viên
            </h2>
            <span className="text-xs text-stone-500">
              Quy đổi: {formatVnd(tierMeta.earn_step_vnd)} = 1 điểm • 1 điểm ={' '}
              {formatVnd(tierMeta.redeem_value_vnd)}
            </span>
          </div>

          {transactions.length === 0 ? (
            <p className="py-8 text-center text-sm text-stone-500">
              Chưa có giao dịch tích hoặc đổi điểm nào.
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-stone-200 text-xs uppercase text-stone-500">
                  <tr>
                    <th className="py-2.5 pr-3">Thời gian</th>
                    <th className="py-2.5 pr-3">Loại</th>
                    <th className="py-2.5 pr-3">Biến động</th>
                    <th className="py-2.5 pr-3">Mã chứng từ</th>
                    <th className="py-2.5">Mô tả chi tiết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {transactions.map((tx) => (
                    <tr key={tx.id}>
                      <td className="py-3 pr-3 text-xs text-stone-500">
                        {formatDateTime(tx.created_at)}
                      </td>
                      <td className="py-3 pr-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            tx.type === 'EARN'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {tx.type === 'EARN' ? 'TÍCH ĐIỂM' : 'ĐỔI ĐIỂM'}
                        </span>
                      </td>
                      <td
                        className={`py-3 pr-3 font-bold ${
                          tx.type === 'EARN' ? 'text-emerald-700' : 'text-amber-800'
                        }`}
                      >
                        {tx.type === 'EARN' ? '+' : '-'}
                        {tx.points} điểm
                      </td>
                      <td className="py-3 pr-3 font-mono text-xs text-stone-600">
                        {tx.order_code || tx.rental_code || '—'}
                      </td>
                      <td className="py-3 text-xs text-stone-700">{tx.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Orders, Rentals & Shipper Journey */}
      {activeTab === 'journey' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-serif text-xl font-bold text-lac-crimson">
                Đơn Mua, Phiếu Thuê &amp; Hành Trình Shipper
              </h2>
              <p className="text-xs text-stone-600">
                Theo dõi trực quan 4 bước giao vận, hạn trả đồ thuê và trạng thái tiền cọc.
              </p>
            </div>
            <Link href="/tracking" className="btn-outline text-xs">
              Mở trang Tra cứu độc lập →
            </Link>
          </div>
          <OrderTrackingList
            orders={orders}
            rentals={rentals}
            onCancelRental={handleCancelRental}
          />
        </div>
      )}

      {/* Tab 3: Body Measurements & AI Undertone */}
      {activeTab === 'profile' && (
        <form onSubmit={handleSaveProfile} className="card-lac p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3">
            <div>
              <h2 className="flex items-center gap-2 font-serif text-lg font-bold text-lac-crimson">
                <Sparkles className="h-5 w-5 text-lac-gold" />
                Hồ Sơ Số Đo &amp; Tông Da (Đồng bộ AI Stylist)
              </h2>
              <p className="text-xs text-stone-500">
                Cập nhật số đo chuẩn để Trợ lý AI Stylist đề xuất size và màu sắc tôn da nhất.
              </p>
            </div>
            <Link href="/stylist" className="btn-outline text-xs">
              Thử phối đồ AI →
            </Link>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="label-lac">Giới tính</label>
              <select
                value={pGender}
                onChange={(e) => setPGender(e.target.value as Gender)}
                className="input-lac"
              >
                <option value="FEMALE">Nữ</option>
                <option value="MALE">Nam</option>
                <option value="OTHER">Khác</option>
              </select>
            </div>
            <div>
              <label className="label-lac">Chiều cao (cm)</label>
              <input
                type="number"
                value={pHeight}
                onChange={(e) => setPHeight(Number(e.target.value))}
                className="input-lac"
              />
            </div>
            <div>
              <label className="label-lac">Cân nặng (kg)</label>
              <input
                type="number"
                value={pWeight}
                onChange={(e) => setPWeight(Number(e.target.value))}
                className="input-lac"
              />
            </div>
            <div>
              <label className="label-lac">Tông da (Undertone)</label>
              <select
                value={pUndertone}
                onChange={(e) => setPUndertone(e.target.value as SkinUndertone)}
                className="input-lac"
              >
                {Object.entries(UNDERTONE_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label-lac">Dáng người (Body Shape)</label>
              <select
                value={pBodyShape}
                onChange={(e) => setPBodyShape(e.target.value as BodyShape)}
                className="input-lac"
              >
                {Object.entries(BODY_SHAPE_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label-lac">Size ưa thích</label>
              <select
                value={pSize}
                onChange={(e) => setPSize(e.target.value)}
                className="input-lac"
              >
                {['S', 'M', 'L', 'XL', 'Freesize'].map((sz) => (
                  <option key={sz} value={sz}>
                    Size {sz}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Personal AI Try-On Photo Library (max 4 photos) */}
          <div className="rounded-2xl border border-amber-200 bg-lac-cream/55 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 font-bold text-lac-crimson">
                  <Camera className="h-4 w-4 text-lac-gold" />
                  Thư viện ảnh Thử đồ AI cá nhân ({savedPhotos.length}/4)
                </div>
                <p className="mt-0.5 text-[11px] text-stone-600">
                  Tải sẵn ảnh chân dung/toàn thân (nén 720px) để dùng nhanh khi xem chi tiết trang phục hoặc tư vấn AI Stylist.
                </p>
              </div>
              <label
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold text-white shadow-sm transition ${
                  savedPhotos.length >= 4 || photoBusy
                    ? 'cursor-not-allowed bg-stone-400'
                    : 'cursor-pointer bg-lac-crimson hover:bg-lac-crimson-dark'
                }`}
              >
                <Upload className="h-3.5 w-3.5" />
                {photoBusy ? 'Đang xử lý...' : 'Tải ảnh từ thiết bị'}
                <input
                  type="file"
                  accept="image/*"
                  disabled={savedPhotos.length >= 4 || photoBusy}
                  onChange={handleUploadProfilePhoto}
                  className="hidden"
                />
              </label>
            </div>

            {savedPhotos.length === 0 ? (
              <div className="mt-3 rounded-xl border border-dashed border-stone-300 bg-white/80 p-5 text-center text-xs text-stone-500">
                Chưa có ảnh nào được lưu. Bạn có thể tải tối đa 4 ảnh chân dung hoặc xóa bất kỳ lúc nào.
              </div>
            ) : (
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {savedPhotos.map((photo, idx) => (
                  <div
                    key={idx}
                    className="group relative overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm"
                  >
                    <img
                      src={photo}
                      alt={`Ảnh thử đồ ${idx + 1}`}
                      className="h-40 w-full object-cover"
                    />
                    <button
                      type="button"
                      disabled={photoBusy}
                      onClick={() => handleDeleteProfilePhoto(idx)}
                      className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-lg bg-black/70 px-2 py-1 text-[10px] font-bold text-white hover:bg-red-700"
                      title="Xóa ảnh này"
                    >
                      <Trash2 className="h-3 w-3" />
                      Xóa ảnh
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-emerald-800">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              Ảnh chỉ thuộc tài khoản của bạn, được dùng nội bộ cho ghép mặc thử AI theo yêu cầu.
            </div>
          </div>

          <button type="submit" className="btn-primary text-xs">
            Lưu Hồ Sơ Số Đo
          </button>
        </form>
      )}

      {/* Tab 4: CSKH Tickets */}
      {activeTab === 'tickets' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleCreateSupportTicket}
            className="card-lac space-y-4 p-5 lg:col-span-5"
          >
            <h3 className="font-serif text-lg font-bold text-lac-crimson">
              Gửi Yêu Cầu Tư Vấn / Hỗ Trợ CSKH
            </h3>
            <div>
              <label className="label-lac">Loại yêu cầu</label>
              <select
                value={csCategory}
                onChange={(e) =>
                  setCsCategory(e.target.value as 'CONSULTATION' | 'COMPLAINT')
                }
                className="input-lac"
              >
                <option value="CONSULTATION">Tư vấn trang phục / Size</option>
                <option value="COMPLAINT">Khiếu nại / Hỗ trợ sau bán</option>
              </select>
            </div>
            <div>
              <label className="label-lac">Nội dung chi tiết</label>
              <textarea
                required
                rows={4}
                value={csNotes}
                onChange={(e) => setCsNotes(e.target.value)}
                placeholder="Mô tả nhu cầu thử đồ, sửa gấu áo dài hoặc phản hồi giao vận..."
                className="input-lac"
              />
            </div>
            <button type="submit" className="btn-primary w-full text-xs">
              Gửi phiếu hỗ trợ
            </button>
          </form>

          <div className="card-lac p-5 lg:col-span-7">
            <h3 className="font-serif text-lg font-bold text-lac-crimson">
              Lịch Sử Phiếu Hỗ Trợ &amp; Đặt Lịch Thử Đồ
            </h3>
            {tickets.length === 0 ? (
              <p className="py-8 text-center text-sm text-stone-500">
                Chưa có phiếu yêu cầu nào.
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                {tickets.map((t) => (
                  <div
                    key={t.id}
                    className="rounded-xl border border-stone-200 bg-lac-cream/50 p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-bold text-lac-crimson">
                        {t.ticket_code}
                      </span>
                      <span className="rounded-full bg-white px-2.5 py-0.5 font-semibold text-stone-700">
                        {CS_CATEGORY_LABEL[t.category] || t.category} •{' '}
                        {TICKET_STATUS_LABEL[t.status] || t.status}
                      </span>
                    </div>
                    <p className="mt-1.5 text-stone-700">{t.notes}</p>
                    <div className="mt-1 text-[11px] text-stone-400">
                      Tạo lúc: {formatDateTime(t.created_at)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
