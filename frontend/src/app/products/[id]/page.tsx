'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Crown,
  Layers,
  MapPin,
  QrCode,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatVnd, LISTING_TYPE_LABEL } from '@/lib/format';
import { useApp } from '@/context/AppContext';
import { Product, ProductVariant } from '@/types';
import QrCodeBox from '@/components/QrCodeBox';

export default function ProductDetailPage() {
  const params = useParams<{ id: string }>();
  const productId = params?.id;

  const {
    user,
    rentalStartDate,
    rentalEndDate,
    setRentalDates,
    addSaleItem,
    addRentalItem,
  } = useApp();

  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedVariant, setSelectedVariant] = useState<ProductVariant | null>(null);
  const [modeTab, setModeTab] = useState<'BUY' | 'RENT'>('BUY');
  const [qty, setQty] = useState(1);
  const [startDate, setStartDate] = useState(rentalStartDate);
  const [endDate, setEndDate] = useState(rentalEndDate);

  const [showFittingModal, setShowFittingModal] = useState(false);
  const [fittingName, setFittingName] = useState('');
  const [fittingPhone, setFittingPhone] = useState('');
  const [fittingTime, setFittingTime] = useState('2026-12-22T15:00');
  const [fittingBusy, setFittingBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  useEffect(() => {
    if (user) {
      setFittingName(user.full_name);
      setFittingPhone(user.phone);
    }
  }, [user]);

  useEffect(() => {
    if (!productId) return;
    setLoading(true);
    apiFetch<{ product: Product }>(`/api/products/${productId}`)
      .then((res) => {
        setProduct(res.product);
        const firstAvailable =
          res.product.variants.find((v) => v.available_qty > 0) ||
          res.product.variants[0] ||
          null;
        setSelectedVariant(firstAvailable);
        if (res.product.listing_type === 'RENT_ONLY') {
          setModeTab('RENT');
        } else {
          setModeTab('BUY');
        }
      })
      .catch((err) => setError((err as Error).message))
      .finally(() => setLoading(false));
  }, [productId]);

  const rentalDays = useMemo(() => {
    const s = new Date(startDate).getTime();
    const e = new Date(endDate).getTime();
    if (Number.isNaN(s) || Number.isNaN(e) || e < s) return 1;
    return Math.max(1, Math.round((e - s) / 86400000));
  }, [startDate, endDate]);

  const isGoldMember = user?.loyalty?.tier === 'GOLD';

  if (loading) {
    return (
      <div className="h-96 animate-pulse rounded-3xl border border-stone-200 bg-white/80" />
    );
  }

  if (error || !product) {
    return (
      <div className="rounded-3xl border border-stone-200 bg-white p-10 text-center">
        <p className="text-sm text-red-700">{error || 'Không tìm thấy sản phẩm.'}</p>
        <Link
          href="/"
          className="mt-4 inline-flex items-center gap-2 rounded-full bg-lac-crimson px-5 py-2 text-xs font-bold text-white"
        >
          <ArrowLeft className="h-4 w-4" /> Về trang chủ
        </Link>
      </div>
    );
  }

  const canBuy = product.listing_type === 'SALE_ONLY' || product.listing_type === 'BOTH';
  const canRent = product.listing_type === 'RENT_ONLY' || product.listing_type === 'BOTH';

  const totalRentalFee = Number(product.rental_price_per_day) * rentalDays * qty;
  const totalDeposit = isGoldMember ? 0 : Number(product.deposit_amount) * qty;

  const handleAddToCart = () => {
    if (!selectedVariant || selectedVariant.available_qty <= 0) {
      setFeedback({ type: 'err', text: 'Size/màu này hiện tạm hết hàng.' });
      return;
    }

    if (modeTab === 'BUY' && canBuy) {
      addSaleItem({
        variant_id: selectedVariant.id,
        product_id: product.id,
        product_name: product.name,
        sku: selectedVariant.sku,
        color: selectedVariant.color,
        size: selectedVariant.size,
        unit_price: Number(product.base_price),
        quantity: Math.min(qty, selectedVariant.available_qty),
        max_qty: selectedVariant.available_qty,
        image_url: product.image_url,
      });
      setFeedback({
        type: 'ok',
        text: `Đã thêm ${qty} "${product.name} (${selectedVariant.color} - Size ${selectedVariant.size})" vào giỏ hàng.`,
      });
    } else if (canRent) {
      setRentalDates(startDate, endDate);
      addRentalItem({
        variant_id: selectedVariant.id,
        product_id: product.id,
        product_name: product.name,
        sku: selectedVariant.sku,
        color: selectedVariant.color,
        size: selectedVariant.size,
        daily_price: Number(product.rental_price_per_day),
        deposit_price: isGoldMember ? 0 : Number(product.deposit_amount),
        quantity: Math.min(qty, selectedVariant.available_qty),
        max_qty: selectedVariant.available_qty,
        image_url: product.image_url,
      });
      setFeedback({
        type: 'ok',
        text: `Đã thêm ${qty} "${product.name} (${selectedVariant.color} - Size ${selectedVariant.size})" vào giỏ Thuê (${rentalDays} ngày).`,
      });
    }
  };

  const handleFittingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVariant) return;
    setFittingBusy(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/cs/tickets', {
        method: 'POST',
        body: JSON.stringify({
          customer_name: fittingName,
          customer_phone: fittingPhone,
          reference_code: selectedVariant.qr_token,
          category: 'FITTING_BOOKING',
          notes: `Đặt lịch thử ${product.name} (${selectedVariant.sku} - ${selectedVariant.color}, Size ${selectedVariant.size}) lúc ${fittingTime.replace('T', ' ')}`,
        }),
      });
      setFeedback({ type: 'ok', text: res.message });
      setShowFittingModal(false);
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    } finally {
      setFittingBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-lac-crimson hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Quay lại Cửa hàng Lạc Việt
        </Link>
        {selectedVariant && (
          <Link
            href={`/qr/${encodeURIComponent(selectedVariant.qr_token)}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-lac-gold bg-white px-3.5 py-1.5 text-xs font-bold text-lac-ink hover:bg-amber-50"
          >
            <QrCode className="h-3.5 w-3.5 text-lac-crimson" />
            Xem thông tin QR mác áo
          </Link>
        )}
      </div>

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Left: Artwork & Cultural Story + QR */}
        <div className="space-y-5 lg:col-span-5">
          <div className="overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-sm">
            <img
              src={product.image_url || '/images/products/ao-dai-ngu-than.svg'}
              alt={product.name}
              className="h-auto w-full object-cover"
            />
          </div>

          <div className="rounded-3xl border border-amber-200 bg-gradient-to-br from-white to-amber-50/70 p-5 shadow-sm">
            <div className="flex items-center gap-2 font-serif text-base font-bold text-lac-crimson">
              <Sparkles className="h-4 w-4 text-lac-gold" />
              Câu chuyện chất liệu &amp; Làng nghề Việt
            </div>
            {product.material && (
              <div className="mt-2 flex items-start gap-2 text-xs font-semibold text-lac-ink">
                <Layers className="mt-0.5 h-3.5 w-3.5 shrink-0 text-lac-gold" />
                <span>Chất liệu: {product.material}</span>
              </div>
            )}
            <p className="mt-2 text-sm leading-relaxed text-stone-700">
              {product.cultural_story}
            </p>

            {selectedVariant && (
              <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-amber-200/80 bg-white p-3.5">
                <div className="space-y-1 text-xs">
                  <div className="font-bold text-lac-ink">Mã QR Sản phẩm (Mác áo)</div>
                  <div className="text-lac-muted">
                    Quét tại cửa hàng để kiểm size kệ &amp; phụ kiện phối kèm
                  </div>
                  <div className="font-mono font-bold text-lac-crimson">
                    {selectedVariant.qr_token}
                  </div>
                </div>
                <QrCodeBox value={selectedVariant.qr_token} size={82} />
              </div>
            )}
          </div>
        </div>

        {/* Right: Configurator */}
        <div className="space-y-6 rounded-3xl border border-stone-200 bg-white p-6 shadow-sm lg:col-span-7 lg:p-8">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-lac-sand px-3 py-1 text-xs font-bold text-lac-crimson">
                {product.category_name}
              </span>
              <span className="rounded-full border border-lac-gold/60 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-900">
                {LISTING_TYPE_LABEL[product.listing_type]}
              </span>
              <span className="font-mono text-xs text-lac-muted">{product.sku_prefix}</span>
            </div>
            <h1 className="mt-3 font-serif text-2xl font-bold text-lac-ink sm:text-3xl">
              {product.name}
            </h1>
          </div>

          {/* 2 Smooth Mode Tabs for BOTH, or single mode */}
          {product.listing_type === 'BOTH' ? (
            <div className="grid grid-cols-2 gap-2 rounded-2xl bg-lac-cream p-1.5">
              <button
                type="button"
                onClick={() => setModeTab('BUY')}
                className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold transition ${
                  modeTab === 'BUY'
                    ? 'bg-lac-crimson text-white shadow'
                    : 'text-lac-ink hover:bg-white/70'
                }`}
              >
                <ShoppingBag className="h-4 w-4" />
                Mua mới ({formatVnd(product.base_price)})
              </button>
              <button
                type="button"
                onClick={() => setModeTab('RENT')}
                className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold transition ${
                  modeTab === 'RENT'
                    ? 'bg-lac-jade text-white shadow'
                    : 'text-lac-ink hover:bg-white/70'
                }`}
              >
                <CalendarClock className="h-4 w-4" />
                Thuê theo ngày ({formatVnd(product.rental_price_per_day)}/ng)
              </button>
            </div>
          ) : (
            <div className="rounded-2xl border border-stone-200 bg-lac-cream/70 p-4">
              {canBuy ? (
                <div>
                  <div className="text-xs text-lac-muted">Giá bán</div>
                  <div className="text-2xl font-bold text-lac-crimson">
                    {formatVnd(product.base_price)}
                  </div>
                </div>
              ) : (
                <div>
                  <div className="text-xs text-lac-muted">Giá thuê theo ngày</div>
                  <div className="text-2xl font-bold text-lac-jade">
                    {formatVnd(product.rental_price_per_day)}/ngày
                  </div>
                  <div className="text-xs text-lac-muted">
                    Tiền cọc tiêu chuẩn: {formatVnd(product.deposit_amount)}/bộ
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Color & Size Selector */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-lac-muted">
              <span>Chọn màu sắc &amp; kích cỡ</span>
              {selectedVariant && (
                <span className="text-lac-jade">
                  Sẵn kệ: {selectedVariant.available_qty} &bull; Đang thuê:{' '}
                  {selectedVariant.rented_qty}
                </span>
              )}
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              {product.variants.map((v) => {
                const outOfStock = v.available_qty <= 0;
                const active = selectedVariant?.id === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    disabled={outOfStock}
                    onClick={() => {
                      setSelectedVariant(v);
                      setQty(1);
                    }}
                    className={`flex items-center justify-between rounded-2xl border px-3.5 py-2.5 text-left text-xs transition ${
                      outOfStock
                        ? 'cursor-not-allowed border-stone-200 bg-stone-100 opacity-45'
                        : active
                        ? 'border-lac-crimson bg-red-50/70 ring-1 ring-lac-crimson'
                        : 'border-stone-200 bg-white hover:border-lac-crimson/50'
                    }`}
                  >
                    <div>
                      <div className="font-bold text-lac-ink">
                        {v.color} &bull; Size {v.size}
                      </div>
                      <div className="font-mono text-[10px] text-lac-muted">{v.sku}</div>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        outOfStock
                          ? 'bg-stone-200 text-stone-600'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {outOfStock ? 'Tạm hết hàng' : `Còn ${v.available_qty}`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Rental Date & Calculator */}
          {modeTab === 'RENT' && canRent && (
            <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold text-lac-muted">
                    Ngày nhận trang phục
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-lac-muted">
                    Ngày trả dự kiến ({rentalDays} ngày)
                  </label>
                  <input
                    type="date"
                    min={startDate}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1 border-t border-emerald-200/70 pt-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-lac-muted">
                    Tổng tiền thuê ({rentalDays} ngày &times; {qty} bộ)
                  </span>
                  <span className="font-bold text-lac-jade">{formatVnd(totalRentalFee)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-lac-muted">Tiền cọc giữ trang phục</span>
                  <span className="font-bold text-lac-ink">{formatVnd(totalDeposit)}</span>
                </div>
              </div>

              {isGoldMember && (
                <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-950">
                  <Crown className="h-4 w-4 shrink-0 text-lac-gold" />
                  Miễn cọc tiền mặt hạng Vàng (GOLD): Bạn được miễn 100% tiền cọc thuê!
                </div>
              )}
            </div>
          )}

          {/* Quantity + Action Buttons */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center rounded-2xl border border-stone-300 bg-white">
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  className="px-3.5 py-2.5 text-sm font-bold hover:text-lac-crimson"
                >
                  -
                </button>
                <span className="w-10 text-center text-sm font-bold">{qty}</span>
                <button
                  type="button"
                  onClick={() =>
                    setQty((q) =>
                      Math.min(Math.max(1, selectedVariant?.available_qty || 1), q + 1)
                    )
                  }
                  className="px-3.5 py-2.5 text-sm font-bold hover:text-lac-crimson"
                >
                  +
                </button>
              </div>

              <button
                type="button"
                disabled={!selectedVariant || selectedVariant.available_qty <= 0}
                onClick={handleAddToCart}
                className={`flex-1 rounded-2xl py-3 text-sm font-bold text-white shadow transition disabled:opacity-50 ${
                  modeTab === 'RENT' && canRent
                    ? 'bg-lac-jade hover:bg-emerald-900'
                    : 'bg-lac-crimson hover:bg-red-900'
                }`}
              >
                {modeTab === 'RENT' && canRent
                  ? `Thêm vào giỏ Thuê (${formatVnd(totalRentalFee)})`
                  : `Thêm vào giỏ Mua (${formatVnd(Number(product.base_price) * qty)})`}
              </button>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setShowFittingModal(true)}
                className="inline-flex items-center justify-center gap-2 rounded-2xl border border-lac-crimson/50 bg-lac-cream py-2.5 text-xs font-bold text-lac-crimson hover:bg-lac-sand"
              >
                <MapPin className="h-4 w-4" />
                Đặt lịch thử đồ tại cửa hàng
              </button>
              <Link
                href="/cart"
                className="inline-flex items-center justify-center gap-2 rounded-2xl border border-stone-300 bg-white py-2.5 text-xs font-bold text-lac-ink hover:bg-stone-50"
              >
                <ShoppingBag className="h-4 w-4" />
                Đi tới Giỏ hàng &amp; Thanh toán &rarr;
              </Link>
            </div>
          </div>

          {feedback && (
            <div
              className={`flex items-start gap-2 rounded-2xl p-3.5 text-sm ${
                feedback.type === 'ok'
                  ? 'border border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border border-red-200 bg-red-50 text-red-800'
              }`}
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{feedback.text}</span>
            </div>
          )}
        </div>
      </div>

      {/* Fitting Booking Modal */}
      {showFittingModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <h2 className="font-serif text-lg font-bold text-lac-crimson">
                Đặt Lịch Thử Đồ Tại Cửa Hàng
              </h2>
              <button
                type="button"
                onClick={() => setShowFittingModal(false)}
                className="rounded-full p-1 text-stone-500 hover:bg-stone-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleFittingSubmit} className="mt-4 space-y-3">
              <div className="rounded-xl bg-lac-cream p-3 text-xs text-lac-ink">
                Mẫu giữ thử: <strong>{product.name}</strong> ({selectedVariant?.color} - Size{' '}
                {selectedVariant?.size})
              </div>
              <div>
                <label className="text-xs font-semibold text-lac-muted">Họ và tên</label>
                <input
                  required
                  value={fittingName}
                  onChange={(e) => setFittingName(e.target.value)}
                  placeholder="Nguyễn Thị Mai"
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-lac-muted">Số điện thoại</label>
                <input
                  required
                  value={fittingPhone}
                  onChange={(e) => setFittingPhone(e.target.value)}
                  placeholder="090xxxxxxx"
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-lac-muted">Thời gian ghé shop</label>
                <input
                  required
                  type="datetime-local"
                  value={fittingTime}
                  onChange={(e) => setFittingTime(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={fittingBusy}
                className="w-full rounded-2xl bg-lac-crimson py-2.5 text-sm font-bold text-white hover:bg-red-900 disabled:opacity-60"
              >
                {fittingBusy ? 'Đang gửi tới CSKH...' : 'Xác nhận Đặt Lịch Thử'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
