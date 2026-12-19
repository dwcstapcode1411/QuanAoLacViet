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
  Palette,
  QrCode,
  Ruler,
  ShoppingBag,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatVnd, LISTING_TYPE_LABEL } from '@/lib/format';
import { useApp } from '@/context/AppContext';
import { Product, ProductVariant, VariantSize } from '@/types';
import QrCodeBox from '@/components/QrCodeBox';
import TryOnModal from '@/components/TryOnModal';

const SIZE_ORDER: VariantSize[] = ['S', 'M', 'L', 'XL', 'Freesize'];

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
  const [selectedColor, setSelectedColor] = useState<string>('');
  const [selectedSize, setSelectedSize] = useState<VariantSize | ''>('');
  const [modeTab, setModeTab] = useState<'BUY' | 'RENT'>('BUY');
  const [qty, setQty] = useState(1);
  const [startDate, setStartDate] = useState(rentalStartDate);
  const [endDate, setEndDate] = useState(rentalEndDate);

  const [tryOnOpen, setTryOnOpen] = useState(false);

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
        if (firstAvailable) {
          setSelectedColor(firstAvailable.color);
          setSelectedSize(firstAvailable.size);
        }
        if (res.product.listing_type === 'RENT_ONLY') {
          setModeTab('RENT');
        } else {
          setModeTab('BUY');
        }
      })
      .catch((err) => setError((err as Error).message))
      .finally(() => setLoading(false));
  }, [productId]);

  const colorOptions = useMemo(() => {
    if (!product) return [];
    const map = new Map<
      string,
      { color: string; image_url: string | null; total_available: number }
    >();
    for (const v of product.variants || []) {
      const cName = String(v.color || 'Mộc').trim();
      const prev = map.get(cName);
      if (!prev) {
        map.set(cName, {
          color: cName,
          image_url: v.image_url || null,
          total_available: Number(v.available_qty || 0),
        });
      } else {
        prev.total_available += Number(v.available_qty || 0);
        if (!prev.image_url && v.image_url) {
          prev.image_url = v.image_url;
        }
      }
    }
    return Array.from(map.values());
  }, [product]);

  const sizeOptions = useMemo(() => {
    if (!product) return [];
    const set = new Set<VariantSize>();
    for (const v of product.variants || []) {
      set.add(v.size);
    }
    return SIZE_ORDER.filter((s) => set.has(s));
  }, [product]);

  const selectedVariant: ProductVariant | null = useMemo(() => {
    if (!product || !product.variants.length) return null;
    return (
      product.variants.find(
        (v) =>
          v.color.trim().toLowerCase() === selectedColor.trim().toLowerCase() &&
          v.size === selectedSize
      ) ||
      product.variants.find(
        (v) => v.color.trim().toLowerCase() === selectedColor.trim().toLowerCase()
      ) ||
      null
    );
  }, [product, selectedColor, selectedSize]);

  const activeMainImage = useMemo(() => {
    const colorMatch = colorOptions.find(
      (c) => c.color.toLowerCase() === selectedColor.trim().toLowerCase()
    );
    return (
      colorMatch?.image_url ||
      selectedVariant?.image_url ||
      product?.image_url ||
      '/images/products/ao-dai-ngu-than.svg'
    );
  }, [colorOptions, selectedColor, selectedVariant, product]);

  const handleSelectColor = (color: string) => {
    setSelectedColor(color);
    setQty(1);
    if (!product) return;
    const sameSizeVariant = product.variants.find(
      (v) =>
        v.color.trim().toLowerCase() === color.trim().toLowerCase() &&
        v.size === selectedSize
    );
    if (!sameSizeVariant || sameSizeVariant.available_qty <= 0) {
      const bestForColor =
        product.variants.find(
          (v) =>
            v.color.trim().toLowerCase() === color.trim().toLowerCase() &&
            v.available_qty > 0
        ) ||
        product.variants.find(
          (v) => v.color.trim().toLowerCase() === color.trim().toLowerCase()
        );
      if (bestForColor) {
        setSelectedSize(bestForColor.size);
      }
    }
  };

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

  const handleAddToCart = (overrideColor?: string) => {
    const chosenVariant =
      overrideColor &&
      overrideColor.trim().toLowerCase() !== selectedColor.trim().toLowerCase()
        ? product.variants.find(
            (v) =>
              v.color.trim().toLowerCase() === overrideColor.trim().toLowerCase() &&
              v.size === selectedSize &&
              v.available_qty > 0
          ) ||
          product.variants.find(
            (v) =>
              v.color.trim().toLowerCase() === overrideColor.trim().toLowerCase() &&
              v.available_qty > 0
          )
        : selectedVariant;

    if (!chosenVariant || chosenVariant.available_qty <= 0) {
      setFeedback({ type: 'err', text: 'Size/màu này hiện tạm hết hàng.' });
      return;
    }

    const itemImg = chosenVariant.image_url || activeMainImage;

    if (modeTab === 'BUY' && canBuy) {
      addSaleItem({
        variant_id: chosenVariant.id,
        product_id: product.id,
        product_name: product.name,
        sku: chosenVariant.sku,
        color: chosenVariant.color,
        size: chosenVariant.size,
        unit_price: Number(product.base_price),
        quantity: Math.min(qty, chosenVariant.available_qty),
        max_qty: chosenVariant.available_qty,
        image_url: itemImg,
      });
      setFeedback({
        type: 'ok',
        text: `Đã thêm ${qty} "${product.name} (${chosenVariant.color} - Size ${chosenVariant.size})" vào giỏ hàng.`,
      });
    } else if (canRent) {
      setRentalDates(startDate, endDate);
      addRentalItem({
        variant_id: chosenVariant.id,
        product_id: product.id,
        product_name: product.name,
        sku: chosenVariant.sku,
        color: chosenVariant.color,
        size: chosenVariant.size,
        daily_price: Number(product.rental_price_per_day),
        deposit_price: isGoldMember ? 0 : Number(product.deposit_amount),
        quantity: Math.min(qty, chosenVariant.available_qty),
        max_qty: chosenVariant.available_qty,
        image_url: itemImg,
      });
      setFeedback({
        type: 'ok',
        text: `Đã thêm ${qty} "${product.name} (${chosenVariant.color} - Size ${chosenVariant.size})" vào giỏ Thuê (${rentalDays} ngày).`,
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
              src={activeMainImage}
              alt={`${product.name} - ${selectedColor}`}
              className="h-auto w-full object-cover transition-all duration-300"
            />
            {colorOptions.some((c) => c.image_url) && (
              <div className="flex items-center gap-2 overflow-x-auto border-t border-stone-100 bg-lac-cream/40 px-3 py-2.5">
                {colorOptions.map((c) => {
                  const thumb = c.image_url || product.image_url || '/images/products/ao-dai-ngu-than.svg';
                  const active = c.color.toLowerCase() === selectedColor.trim().toLowerCase();
                  return (
                    <button
                      key={c.color}
                      type="button"
                      onClick={() => handleSelectColor(c.color)}
                      className={`flex shrink-0 items-center gap-1.5 rounded-xl border px-2 py-1 text-[11px] font-semibold transition ${
                        active
                          ? 'border-lac-crimson bg-white text-lac-crimson ring-1 ring-lac-crimson'
                          : 'border-stone-200 bg-white/80 text-stone-600 hover:border-lac-gold'
                      }`}
                    >
                      <img src={thumb} alt={c.color} className="h-8 w-7 rounded object-cover" />
                      <span>{c.color}</span>
                    </button>
                  );
                })}
              </div>
            )}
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

          {/* Separate Color & Size Selectors */}
          <div className="space-y-4">
            {/* Row 1: Color */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-lac-muted">
                <span className="flex items-center gap-1.5">
                  <Palette className="h-3.5 w-3.5 text-lac-crimson" />
                  1. Chọn Màu sắc: <strong className="text-lac-ink">{selectedColor}</strong>
                </span>
                {selectedVariant && (
                  <span className="font-mono text-[11px] text-lac-crimson">
                    {selectedVariant.sku}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {colorOptions.map((c) => {
                  const active = c.color.toLowerCase() === selectedColor.trim().toLowerCase();
                  return (
                    <button
                      key={c.color}
                      type="button"
                      onClick={() => handleSelectColor(c.color)}
                      className={`inline-flex items-center gap-2 rounded-2xl border px-3.5 py-2 text-xs font-bold transition ${
                        active
                          ? 'border-lac-crimson bg-red-50/80 text-lac-crimson ring-1 ring-lac-crimson'
                          : 'border-stone-200 bg-white text-lac-ink hover:border-lac-crimson/50'
                      }`}
                    >
                      {c.image_url && (
                        <img
                          src={c.image_url}
                          alt={c.color}
                          className="h-5 w-5 rounded-full border border-stone-200 object-cover"
                        />
                      )}
                      <span>{c.color}</span>
                      <span className="text-[10px] font-normal text-stone-500">
                        ({c.total_available})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Row 2: Size */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-lac-muted">
                <span className="flex items-center gap-1.5">
                  <Ruler className="h-3.5 w-3.5 text-lac-crimson" />
                  2. Chọn Kích cỡ (Size)
                </span>
                {selectedVariant && (
                  <span
                    className={
                      selectedVariant.available_qty > 0
                        ? 'text-lac-jade'
                        : 'text-stone-500'
                    }
                  >
                    {selectedVariant.available_qty > 0
                      ? `Sẵn kệ: ${selectedVariant.available_qty} • Đang thuê: ${selectedVariant.rented_qty}`
                      : 'Tạm hết hàng cho màu này'}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {sizeOptions.map((sz) => {
                  const matched = product.variants.find(
                    (v) =>
                      v.color.trim().toLowerCase() === selectedColor.trim().toLowerCase() &&
                      v.size === sz
                  );
                  const qtyAvail = Number(matched?.available_qty || 0);
                  const outOfStock = !matched || qtyAvail <= 0;
                  const active = selectedSize === sz;

                  return (
                    <button
                      key={sz}
                      type="button"
                      disabled={outOfStock}
                      onClick={() => {
                        setSelectedSize(sz);
                        setQty(1);
                      }}
                      className={`min-w-[84px] rounded-2xl border px-3.5 py-2 text-center text-xs transition ${
                        outOfStock
                          ? 'cursor-not-allowed border-stone-200 bg-stone-100 text-stone-400 opacity-50'
                          : active
                          ? 'border-lac-crimson bg-lac-crimson text-white shadow-sm'
                          : 'border-stone-200 bg-white text-lac-ink hover:border-lac-crimson/60'
                      }`}
                    >
                      <div className="font-bold">Size {sz}</div>
                      <div
                        className={`text-[10px] ${
                          outOfStock
                            ? 'text-stone-500'
                            : active
                            ? 'text-amber-100'
                            : 'text-emerald-700'
                        }`}
                      >
                        {outOfStock ? 'Tạm hết hàng' : `Còn ${qtyAvail}`}
                      </div>
                    </button>
                  );
                })}
              </div>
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
                onClick={() => handleAddToCart()}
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

            <div className="grid gap-2.5 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => setTryOnOpen(true)}
                className="inline-flex items-center justify-center gap-2 rounded-2xl border border-lac-gold bg-gradient-to-r from-amber-50 to-lac-cream py-2.5 text-xs font-bold text-lac-crimson shadow-sm hover:from-amber-100 hover:to-lac-sand"
              >
                <Wand2 className="h-4 w-4 text-lac-gold" />
                Ghép ảnh mặc thử AI
              </button>
              <button
                type="button"
                onClick={() => setShowFittingModal(true)}
                className="inline-flex items-center justify-center gap-2 rounded-2xl border border-lac-crimson/50 bg-lac-cream py-2.5 text-xs font-bold text-lac-crimson hover:bg-lac-sand"
              >
                <MapPin className="h-4 w-4" />
                Đặt lịch thử tại shop
              </button>
              <Link
                href="/cart"
                className="inline-flex items-center justify-center gap-2 rounded-2xl border border-stone-300 bg-white py-2.5 text-xs font-bold text-lac-ink hover:bg-stone-50"
              >
                <ShoppingBag className="h-4 w-4" />
                Giỏ hàng &amp; Thanh toán &rarr;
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

      {/* Virtual AI Try-On Modal */}
      <TryOnModal
        open={tryOnOpen}
        onClose={() => setTryOnOpen(false)}
        productId={product.id}
        productName={product.name}
        material={product.material}
        availableColors={colorOptions}
        defaultColor={selectedColor}
        onSelectColor={(c) => handleSelectColor(c)}
        onAddToCart={(c) => handleAddToCart(c)}
      />
    </div>
  );
}
