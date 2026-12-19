'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  BarChart3,
  CheckCircle2,
  Coins,
  Edit3,
  Package,
  Plus,
  ShoppingBag,
  Sparkles,
  Store,
  Tag,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import RoleGate from '@/components/RoleGate';
import ProductFormModal from '@/components/ProductFormModal';
import { useApp } from '@/context/AppContext';
import { apiFetch } from '@/lib/api';
import {
  formatDateOnly,
  formatVnd,
  LISTING_TYPE_LABEL,
  PROMO_SCOPE_LABEL,
  TIER_LABEL,
} from '@/lib/format';
import { Category, ListingType, LoyaltyTier, Product, Promotion } from '@/types';

interface OwnerStatsResponse {
  revenue_streams: {
    online_web_revenue: number;
    pos_offline_revenue: number;
    rental_revenue: number;
    total_gross_revenue: number;
    paid_sales_revenue: number;
  };
  orders: {
    online_web_revenue: number;
    pos_offline_revenue: number;
    online_order_count: number;
    pos_order_count: number;
    pending_orders: number;
  };
  rentals: {
    rental_total_revenue: number;
    rental_fee_revenue: number;
    rental_penalty_revenue: number;
    held_deposits: number;
    rental_count: number;
    active_rentals: number;
    overdue_rentals: number;
  };
  inventory: {
    total_available: number;
    total_rented: number;
    total_laundry: number;
    low_stock_alerts: number;
  };
  top_products: Array<{
    id: number;
    sku_prefix: string;
    name: string;
    listing_type: ListingType;
    sold_qty: number;
    rented_times: number;
  }>;
  loyalty_tiers: Array<{
    tier: LoyaltyTier;
    member_count: number;
    total_points: number;
  }>;
}

function toDatetimeLocal(mysqlDate: string | null | undefined, fallback: string) {
  if (!mysqlDate) return fallback;
  const d = new Date(mysqlDate);
  if (Number.isNaN(d.getTime())) return fallback;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function toMysqlDatetime(dtLocal: string) {
  if (!dtLocal) return '2026-01-01 00:00:00';
  return `${dtLocal.replace('T', ' ').slice(0, 16)}:00`;
}

export default function OwnerDashboardPage() {
  const { user } = useApp();
  const [stats, setStats] = useState<OwnerStatsResponse | null>(null);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  // Promo create / edit state
  const [editingPromoId, setEditingPromoId] = useState<number | null>(null);
  const [promoCode, setPromoCode] = useState('');
  const [promoName, setPromoName] = useState('');
  const [promoTheme, setPromoTheme] = useState('');
  const [promoDesc, setPromoDesc] = useState('');
  const [promoType, setPromoType] = useState<'PERCENT' | 'FIXED_AMOUNT'>('PERCENT');
  const [promoValue, setPromoValue] = useState(15);
  const [promoMinOrder, setPromoMinOrder] = useState(300000);
  const [promoScope, setPromoScope] = useState<'ALL' | 'SALE' | 'RENTAL'>('ALL');
  const [promoStart, setPromoStart] = useState('2026-01-01T00:00');
  const [promoEnd, setPromoEnd] = useState('2027-12-31T23:59');

  const loadOwnerData = useCallback(async () => {
    try {
      const [statsRes, promoRes, prodRes, catRes] = await Promise.all([
        apiFetch<OwnerStatsResponse>('/api/dashboard/owner-stats'),
        apiFetch<{ promotions: Promotion[] }>('/api/promotions?all=true'),
        apiFetch<{ products: Product[] }>('/api/products?includeInactive=true'),
        apiFetch<{ categories: Category[] }>('/api/catalog/categories'),
      ]);
      setStats(statsRes);
      setPromotions(promoRes.promotions || []);
      setProducts(prodRes.products || []);
      setCategories(catRes.categories || []);
    } catch (err) {
      console.error(err);
    }
  }, []);

  useEffect(() => {
    if (user && ['SHOP_MANAGER', 'ADMIN'].includes(user.role)) {
      loadOwnerData();
    }
  }, [user, loadOwnerData]);

  const resetPromoForm = () => {
    setEditingPromoId(null);
    setPromoCode('');
    setPromoName('');
    setPromoTheme('');
    setPromoDesc('');
    setPromoType('PERCENT');
    setPromoValue(15);
    setPromoMinOrder(300000);
    setPromoScope('ALL');
    setPromoStart('2026-01-01T00:00');
    setPromoEnd('2027-12-31T23:59');
  };

  const startEditPromo = (p: Promotion) => {
    setEditingPromoId(p.id);
    setPromoCode(p.code);
    setPromoName(p.name);
    setPromoTheme(p.holiday_theme || '');
    setPromoDesc(p.description || '');
    setPromoType(p.discount_type);
    setPromoValue(Number(p.discount_value));
    setPromoMinOrder(Number(p.min_order_amount));
    setPromoScope(p.applicable_to);
    setPromoStart(toDatetimeLocal(p.start_date, '2026-01-01T00:00'));
    setPromoEnd(toDatetimeLocal(p.end_date, '2027-12-31T23:59'));
  };

  const handleSavePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const payload = {
      code: promoCode.trim().toUpperCase(),
      name: promoName.trim(),
      holiday_theme: promoTheme.trim() || null,
      description: promoDesc.trim() || `Ưu đãi ${promoTheme || promoName} tại Lạc Việt`,
      discount_type: promoType,
      discount_value: Number(promoValue),
      min_order_amount: Number(promoMinOrder || 0),
      applicable_to: promoScope,
      start_date: toMysqlDatetime(promoStart),
      end_date: toMysqlDatetime(promoEnd),
    };

    try {
      if (editingPromoId) {
        const res = await apiFetch<{ message: string }>(
          `/api/promotions/${editingPromoId}`,
          {
            method: 'PUT',
            body: JSON.stringify(payload),
          }
        );
        setFeedback({ type: 'ok', text: res.message });
      } else {
        const res = await apiFetch<{ message: string }>('/api/promotions', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setFeedback({ type: 'ok', text: res.message });
      }
      resetPromoForm();
      await loadOwnerData();
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  };

  const handleTogglePromo = async (p: Promotion) => {
    setFeedback(null);
    try {
      const res = await apiFetch<{ message: string }>(`/api/promotions/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !Boolean(p.is_active) }),
      });
      setFeedback({ type: 'ok', text: res.message });
      await loadOwnerData();
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  };

  const handleDeletePromo = async (p: Promotion) => {
    setFeedback(null);
    try {
      await apiFetch(`/api/promotions/${p.id}`, { method: 'DELETE' });
      setFeedback({
        type: 'ok',
        text: `Đã xóa hoặc ngừng kích hoạt mã ưu đãi ${p.code}.`,
      });
      if (editingPromoId === p.id) resetPromoForm();
      await loadOwnerData();
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  };

  const streams = stats?.revenue_streams;
  const maxStreamVal = Math.max(
    1,
    streams?.online_web_revenue || 0,
    streams?.pos_offline_revenue || 0,
    streams?.rental_revenue || 0
  );
  const totalGross = Math.max(1, streams?.total_gross_revenue || 0);

  const tierMap = new Map<LoyaltyTier, { member_count: number; total_points: number }>();
  for (const row of stats?.loyalty_tiers || []) {
    tierMap.set(row.tier, {
      member_count: Number(row.member_count || 0),
      total_points: Number(row.total_points || 0),
    });
  }

  return (
    <RoleGate
      allowedRoles={['SHOP_MANAGER', 'ADMIN']}
      pageTitle="Điều Hành Kinh Doanh Lạc Việt"
      pageSubtitle="Vui lòng đăng nhập bằng tài khoản Quản lý cửa hàng."
    >
      <div className="space-y-6">
        {/* Header */}
        <div className="rounded-3xl bg-gradient-to-br from-lac-crimson via-[#731D15] to-[#4A110B] p-6 text-lac-cream shadow-md">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-amber-200">
                <TrendingUp className="h-3.5 w-3.5 text-lac-gold" />
                Điều Hành Kinh Doanh Đa Kênh
              </div>
              <h1 className="mt-2 font-serif text-3xl font-bold">
                Bảng Điều Khiển Chủ Shop Quần Áo Lạc Việt
              </h1>
              <p className="mt-1 text-xs text-amber-100/90">
                Theo dõi doanh thu bán hàng trực tuyến, tại cửa hàng, dịch vụ cho thuê, quỹ tiền cọc và chiến dịch ưu đãi lễ hội.
              </p>
            </div>
            {streams && (
              <div className="rounded-2xl bg-black/25 px-5 py-3 text-right backdrop-blur">
                <div className="text-[11px] uppercase tracking-wider text-amber-200">
                  Tổng doanh thu gộp
                </div>
                <div className="font-serif text-2xl font-extrabold text-lac-gold sm:text-3xl">
                  {formatVnd(streams.total_gross_revenue)}
                </div>
              </div>
            )}
          </div>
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

        {/* KPI Cards */}
        {stats && (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="card-lac p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-stone-500">
                <span>Bán Online Web</span>
                <ShoppingBag className="h-4 w-4 text-lac-crimson" />
              </div>
              <div className="mt-2 font-serif text-2xl font-bold text-lac-crimson">
                {formatVnd(stats.revenue_streams.online_web_revenue)}
              </div>
              <div className="mt-1 text-xs text-stone-600">
                {stats.orders.online_order_count} đơn • Chờ gói:{' '}
                <strong>{stats.orders.pending_orders}</strong>
              </div>
            </div>

            <div className="card-lac p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-stone-500">
                <span>Bán tại Quầy POS</span>
                <Store className="h-4 w-4 text-emerald-700" />
              </div>
              <div className="mt-2 font-serif text-2xl font-bold text-emerald-800">
                {formatVnd(stats.revenue_streams.pos_offline_revenue)}
              </div>
              <div className="mt-1 text-xs text-stone-600">
                {stats.orders.pos_order_count} hóa đơn vật lý
              </div>
            </div>

            <div className="card-lac p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-stone-500">
                <span>Cho Thuê Trang Phục</span>
                <Sparkles className="h-4 w-4 text-lac-gold" />
              </div>
              <div className="mt-2 font-serif text-2xl font-bold text-amber-800">
                {formatVnd(stats.revenue_streams.rental_revenue)}
              </div>
              <div className="mt-1 text-xs text-stone-600">
                {stats.rentals.rental_count} hợp đồng • Quá hạn:{' '}
                <strong className="text-red-700">{stats.rentals.overdue_rentals}</strong>
              </div>
            </div>

            <div className="card-lac p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-stone-500">
                <span>Quỹ Tiền Cọc Đang Giữ</span>
                <Coins className="h-4 w-4 text-lac-crimson" />
              </div>
              <div className="mt-2 font-serif text-2xl font-bold text-lac-ink">
                {formatVnd(stats.rentals.held_deposits)}
              </div>
              <div className="mt-1 text-xs text-stone-600">
                Tồn kho sẵn: <strong>{stats.inventory.total_available}</strong> • Cảnh báo:{' '}
                <strong className="text-red-700">{stats.inventory.low_stock_alerts}</strong>
              </div>
            </div>
          </div>
        )}

        {/* Revenue Chart (3 Streams) + Loyalty Tier Breakdown */}
        {stats && (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Bar Chart */}
            <div className="card-lac p-6 lg:col-span-7">
              <div className="flex items-center justify-between border-b border-stone-100 pb-3">
                <h2 className="flex items-center gap-2 font-serif text-lg font-bold text-lac-crimson">
                  <BarChart3 className="h-5 w-5 text-lac-gold" />
                  So Sánh 3 Dòng Doanh Thu
                </h2>
                <span className="text-xs text-stone-500">
                  Tổng: {formatVnd(stats.revenue_streams.total_gross_revenue)}
                </span>
              </div>

              <div className="mt-5 space-y-5">
                {[
                  {
                    label: 'Bán Online Web',
                    value: stats.revenue_streams.online_web_revenue,
                    barClass: 'bg-lac-crimson',
                    textClass: 'text-lac-crimson',
                  },
                  {
                    label: 'Bán tại Quầy POS',
                    value: stats.revenue_streams.pos_offline_revenue,
                    barClass: 'bg-lac-jade',
                    textClass: 'text-lac-jade',
                  },
                  {
                    label: 'Cho Thuê Trang Phục & Phạt trễ',
                    value: stats.revenue_streams.rental_revenue,
                    barClass: 'bg-lac-gold',
                    textClass: 'text-amber-800',
                  },
                ].map((bar) => {
                  const widthPct = Math.max(
                    bar.value > 0 ? 4 : 0,
                    Math.round((bar.value / maxStreamVal) * 100)
                  );
                  const sharePct =
                    stats.revenue_streams.total_gross_revenue > 0
                      ? ((bar.value / totalGross) * 100).toFixed(1)
                      : '0.0';
                  return (
                    <div key={bar.label} className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between text-xs">
                        <span className="font-semibold text-lac-ink">{bar.label}</span>
                        <span className={`font-bold ${bar.textClass}`}>
                          {formatVnd(bar.value)} ({sharePct}%)
                        </span>
                      </div>
                      <div className="h-4 w-full overflow-hidden rounded-full bg-lac-sand/70">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${bar.barClass}`}
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Loyalty Tier Stats */}
            <div className="card-lac p-6 lg:col-span-5">
              <h2 className="flex items-center gap-2 border-b border-stone-100 pb-3 font-serif text-lg font-bold text-lac-crimson">
                <Award className="h-5 w-5 text-lac-gold" />
                Thống Kê Thành Viên Theo Hạng
              </h2>
              <div className="mt-4 space-y-3">
                {(['GOLD', 'SILVER', 'BRONZE'] as LoyaltyTier[]).map((tier) => {
                  const info = tierMap.get(tier) || { member_count: 0, total_points: 0 };
                  const meta = TIER_LABEL[tier];
                  return (
                    <div
                      key={tier}
                      className="flex items-center justify-between rounded-2xl border border-stone-200 bg-lac-cream/60 px-4 py-3"
                    >
                      <div>
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                        <div className="mt-1 text-xs text-stone-500">
                          Tổng điểm lưu hành:{' '}
                          <strong>{info.total_points.toLocaleString('vi-VN')} điểm</strong>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-serif text-2xl font-bold text-lac-ink">
                          {info.member_count}
                        </div>
                        <div className="text-[11px] text-stone-500">khách hàng</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Top Selling & Rented Products */}
        {stats && (
          <div className="card-lac p-6">
            <h2 className="flex items-center gap-2 font-serif text-lg font-bold text-lac-crimson">
              <Package className="h-5 w-5 text-lac-gold" />
              Top Sản Phẩm Bán Chạy &amp; Được Thuê Nhiều Nhất
            </h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-stone-200 bg-lac-cream/70 text-stone-600">
                  <tr>
                    <th className="p-3">Hạng</th>
                    <th className="p-3">Mã SKU</th>
                    <th className="p-3">Tên trang phục / sản phẩm</th>
                    <th className="p-3">Mô hình</th>
                    <th className="p-3 text-center">SL Đã Bán</th>
                    <th className="p-3 text-center">Lượt Đã Thuê</th>
                    <th className="p-3 text-center">Tổng tương tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {stats.top_products.map((tp, idx) => {
                    const totalTx = Number(tp.sold_qty) + Number(tp.rented_times);
                    return (
                      <tr key={tp.id} className="hover:bg-lac-cream/40">
                        <td className="p-3 font-bold text-lac-crimson">#{idx + 1}</td>
                        <td className="p-3 font-mono font-bold text-stone-700">
                          {tp.sku_prefix}
                        </td>
                        <td className="p-3 font-semibold text-lac-ink">{tp.name}</td>
                        <td className="p-3">
                          <span className="rounded-full bg-lac-sand px-2.5 py-0.5 text-[10px] font-bold text-lac-crimson">
                            {LISTING_TYPE_LABEL[tp.listing_type]}
                          </span>
                        </td>
                        <td className="p-3 text-center font-bold text-emerald-700">
                          {tp.sold_qty}
                        </td>
                        <td className="p-3 text-center font-bold text-amber-800">
                          {tp.rented_times}
                        </td>
                        <td className="p-3 text-center font-extrabold text-lac-crimson">
                          {totalTx}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Product Gallery & Per-Color Image Management */}
        <div className="card-lac p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 font-serif text-lg font-bold text-lac-crimson">
                <Package className="h-5 w-5 text-lac-gold" />
                Quản Lý Trang Phục, Ảnh Theo Màu &amp; Kích Cỡ ({products.length})
              </h2>
              <p className="mt-0.5 text-xs text-stone-500">
                Thay ảnh chụp thực tế theo từng màu sắc, thêm mới hoặc chỉnh sửa size S–Freesize trực tiếp.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingProduct(null);
                setProductModalOpen(true);
              }}
              className="btn-primary text-xs"
            >
              <Plus className="h-4 w-4" />
              Thêm sản phẩm mới
            </button>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {products.map((prod) => {
              const uniqueColors = Array.from(
                new Set((prod.variants || []).map((v) => v.color).filter(Boolean))
              );
              return (
                <div
                  key={prod.id}
                  className="flex items-center gap-3 rounded-2xl border border-stone-200 bg-lac-cream/35 p-3"
                >
                  <img
                    src={prod.image_url || '/images/products/ao-dai-ngu-than.svg'}
                    alt={prod.name}
                    className="h-20 w-16 shrink-0 rounded-xl border border-stone-200 bg-white object-cover"
                  />
                  <div className="min-w-0 flex-1 text-xs">
                    <div className="font-mono text-[10px] font-bold text-lac-crimson">
                      {prod.sku_prefix}
                    </div>
                    <div className="truncate font-bold text-lac-ink">{prod.name}</div>
                    <div className="mt-0.5 text-[11px] text-stone-500">
                      {uniqueColors.length} màu • Tồn: {prod.total_available}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingProduct(prod);
                        setProductModalOpen(true);
                      }}
                      className="mt-2 inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold text-lac-crimson hover:bg-lac-crimson hover:text-white"
                    >
                      <Edit3 className="h-3 w-3" />
                      Sửa / Đổi ảnh
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Holiday Promotions CRUD */}
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleSavePromo}
            className="card-lac space-y-3.5 p-6 lg:col-span-5"
          >
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <h2 className="flex items-center gap-2 font-serif text-lg font-bold text-lac-crimson">
                <Tag className="h-5 w-5 text-lac-gold" />
                {editingPromoId ? 'Cập Nhật Chiến Dịch Lễ Hội' : 'Tạo Chiến Dịch Lễ Hội Mới'}
              </h2>
              {editingPromoId && (
                <button
                  type="button"
                  onClick={resetPromoForm}
                  className="text-xs font-semibold text-stone-500 underline"
                >
                  Hủy sửa
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label-lac">Mã ưu đãi *</label>
                <input
                  required
                  disabled={Boolean(editingPromoId)}
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                  placeholder="TETDOANVIEN"
                  className="input-lac font-mono text-xs uppercase disabled:bg-stone-100"
                />
              </div>
              <div>
                <label className="label-lac">Chủ đề ngày lễ</label>
                <input
                  value={promoTheme}
                  onChange={(e) => setPromoTheme(e.target.value)}
                  placeholder="Tết Cổ Truyền / 2/9"
                  className="input-lac text-xs"
                />
              </div>
            </div>

            <div>
              <label className="label-lac">Tên chiến dịch *</label>
              <input
                required
                value={promoName}
                onChange={(e) => setPromoName(e.target.value)}
                placeholder="Ưu đãi Cổ phục Tết Lạc Việt 2026"
                className="input-lac text-xs"
              />
            </div>

            <div>
              <label className="label-lac">Mô tả chi tiết</label>
              <input
                value={promoDesc}
                onChange={(e) => setPromoDesc(e.target.value)}
                placeholder="Áp dụng cho hóa đơn từ 300.000đ..."
                className="input-lac text-xs"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="label-lac">Loại giảm</label>
                <select
                  value={promoType}
                  onChange={(e) =>
                    setPromoType(e.target.value as 'PERCENT' | 'FIXED_AMOUNT')
                  }
                  className="input-lac text-xs"
                >
                  <option value="PERCENT">Phần trăm (%)</option>
                  <option value="FIXED_AMOUNT">Số tiền (VNĐ)</option>
                </select>
              </div>
              <div>
                <label className="label-lac">Giá trị giảm *</label>
                <input
                  required
                  type="number"
                  min={1}
                  value={promoValue}
                  onChange={(e) => setPromoValue(Number(e.target.value))}
                  className="input-lac text-xs font-bold"
                />
              </div>
              <div>
                <label className="label-lac">Áp dụng cho</label>
                <select
                  value={promoScope}
                  onChange={(e) =>
                    setPromoScope(e.target.value as 'ALL' | 'SALE' | 'RENTAL')
                  }
                  className="input-lac text-xs"
                >
                  <option value="ALL">Tất cả (Mua &amp; Thuê)</option>
                  <option value="SALE">Chỉ mua hàng</option>
                  <option value="RENTAL">Chỉ cho thuê</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="label-lac">Đơn tối thiểu</label>
                <input
                  type="number"
                  min={0}
                  value={promoMinOrder}
                  onChange={(e) => setPromoMinOrder(Number(e.target.value))}
                  className="input-lac text-xs"
                />
              </div>
              <div>
                <label className="label-lac">Bắt đầu</label>
                <input
                  type="datetime-local"
                  value={promoStart}
                  onChange={(e) => setPromoStart(e.target.value)}
                  className="input-lac text-[11px]"
                />
              </div>
              <div>
                <label className="label-lac">Kết thúc</label>
                <input
                  type="datetime-local"
                  value={promoEnd}
                  onChange={(e) => setPromoEnd(e.target.value)}
                  className="input-lac text-[11px]"
                />
              </div>
            </div>

            <button type="submit" className="btn-primary w-full py-2.5 text-xs">
              <Plus className="h-4 w-4" />
              {editingPromoId ? 'Lưu cập nhật ưu đãi' : 'Phát hành chiến dịch lễ hội'}
            </button>
          </form>

          <div className="card-lac p-6 lg:col-span-7">
            <h2 className="font-serif text-lg font-bold text-lac-crimson">
              Danh Sách Chương Trình Ưu Đãi Ngày Lễ ({promotions.length})
            </h2>
            <div className="mt-4 space-y-3">
              {promotions.map((p) => {
                const active = Boolean(p.is_active);
                return (
                  <div
                    key={p.id}
                    className={`rounded-2xl border p-4 text-xs transition ${
                      active
                        ? 'border-lac-gold/40 bg-lac-cream/50'
                        : 'border-stone-200 bg-stone-50 opacity-75'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-lg bg-lac-crimson px-2.5 py-0.5 font-mono font-bold text-white">
                            {p.code}
                          </span>
                          <strong className="text-sm text-lac-ink">{p.name}</strong>
                          {p.holiday_theme && (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                              {p.holiday_theme}
                            </span>
                          )}
                        </div>
                        <div className="mt-1.5 text-stone-600">
                          Giảm:{' '}
                          <strong className="text-lac-crimson">
                            {p.discount_type === 'PERCENT'
                              ? `${Number(p.discount_value)}%`
                              : formatVnd(p.discount_value)}
                          </strong>{' '}
                          • Phạm vi:{' '}
                          <strong>
                            {PROMO_SCOPE_LABEL[p.applicable_to] || p.applicable_to}
                          </strong>{' '}
                          • Đơn từ <strong>{formatVnd(p.min_order_amount)}</strong>
                        </div>
                        <div className="mt-0.5 text-[11px] text-stone-500">
                          Hiệu lực: {formatDateOnly(p.start_date)} → {formatDateOnly(p.end_date)}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={active}
                          onClick={() => handleTogglePromo(p)}
                          className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                            active
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-stone-200 text-stone-600'
                          }`}
                        >
                          {active ? 'Đang bật' : 'Đã tắt'}
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditPromo(p)}
                          className="rounded-lg border border-stone-200 bg-white p-1.5 text-stone-600 hover:border-lac-crimson hover:text-lac-crimson"
                          title="Chỉnh sửa"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeletePromo(p)}
                          className="rounded-lg border border-red-200 bg-white p-1.5 text-red-600 hover:bg-red-50"
                          title="Xóa / Tắt"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        <ProductFormModal
          open={productModalOpen}
          editingProduct={editingProduct}
          categories={categories}
          onClose={() => setProductModalOpen(false)}
          onSaved={async (msg) => {
            setFeedback({ type: 'ok', text: msg });
            await loadOwnerData();
          }}
        />
      </div>
    </RoleGate>
  );
}
