'use client';

import React, { useState } from 'react';
import {
  X,
  ShoppingBag,
  CalendarClock,
  Sparkles,
  CheckCircle2,
  MapPin,
  Layers,
  Tag,
} from 'lucide-react';
import { Product, ProductVariant } from '@/types';
import { formatVnd, LISTING_TYPE_LABEL } from '@/lib/format';
import { useApp } from '@/context/AppContext';
import { apiFetch } from '@/lib/api';
import QrCodeBox from './QrCodeBox';

interface ProductModalProps {
  product: Product;
  onClose: () => void;
}

export default function ProductModal({ product, onClose }: ProductModalProps) {
  const { user, addSaleItem, addRentalItem } = useApp();
  const [selectedVariant, setSelectedVariant] = useState<ProductVariant>(
    product.variants[0]
  );
  const [qty, setQty] = useState(1);
  const [showFittingForm, setShowFittingForm] = useState(false);
  const [customerName, setCustomerName] = useState(user?.full_name || '');
  const [customerPhone, setCustomerPhone] = useState(user?.phone || '');
  const [appointmentTime, setAppointmentTime] = useState('2026-12-22T15:00');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [submittingFitting, setSubmittingFitting] = useState(false);

  const canBuy =
    product.listing_type === 'SALE_ONLY' || product.listing_type === 'BOTH';
  const canRent =
    product.listing_type === 'RENT_ONLY' || product.listing_type === 'BOTH';

  const handleAddSale = () => {
    if (!selectedVariant || selectedVariant.available_qty <= 0) {
      setFeedback({ type: 'err', text: 'Biến thể này hiện tạm hết hàng sẵn trong kho.' });
      return;
    }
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
      text: `Đã thêm ${qty} "${product.name} (${selectedVariant.color} - ${selectedVariant.size})" vào giỏ hàng.`,
    });
  };

  const handleAddRent = () => {
    if (!selectedVariant || selectedVariant.available_qty <= 0) {
      setFeedback({ type: 'err', text: 'Mẫu này hiện không còn bộ sẵn cho thuê.' });
      return;
    }
    addRentalItem({
      variant_id: selectedVariant.id,
      product_id: product.id,
      product_name: product.name,
      sku: selectedVariant.sku,
      color: selectedVariant.color,
      size: selectedVariant.size,
      daily_price: Number(product.rental_price_per_day),
      deposit_price: Number(product.deposit_amount),
      quantity: Math.min(qty, selectedVariant.available_qty),
      max_qty: selectedVariant.available_qty,
      image_url: product.image_url,
    });
    setFeedback({
      type: 'ok',
      text: `Đã thêm ${qty} "${product.name} (${selectedVariant.color} - ${selectedVariant.size})" vào giỏ Thuê đồ.`,
    });
  };

  const handleFittingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVariant) return;
    setSubmittingFitting(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/cs/tickets', {
        method: 'POST',
        body: JSON.stringify({
          customer_name: customerName,
          customer_phone: customerPhone,
          reference_code: selectedVariant.qr_token,
          category: 'FITTING_BOOKING',
          notes: `Hẹn thử ${product.name} (${selectedVariant.sku}) lúc ${appointmentTime.replace('T', ' ')}`,
        }),
      });
      setFeedback({ type: 'ok', text: res.message });
      setShowFittingForm(false);
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    } finally {
      setSubmittingFitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="relative max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-3xl bg-lac-cream shadow-2xl">
        <button
          onClick={onClose}
          className="sticky top-4 float-right mr-4 mt-4 rounded-full bg-white p-2 text-stone-600 shadow hover:text-lac-crimson"
          aria-label="Đóng"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="grid gap-6 p-6 md:grid-cols-12 md:p-8">
          <div className="space-y-4 md:col-span-5">
            <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
              <img
                src={product.image_url || '/images/products/ao-dai-ngu-than.svg'}
                alt={product.name}
                className="h-auto w-full object-cover"
              />
            </div>

            {selectedVariant && (
              <div className="flex items-center justify-between rounded-2xl border border-stone-200 bg-white p-3.5">
                <div className="space-y-1 text-xs">
                  <div className="font-semibold text-lac-ink">Mã QR Sản phẩm</div>
                  <div className="text-lac-muted">
                    Quét tại cửa hàng để xem size còn sẵn &amp; gợi ý phối đồ
                  </div>
                  <div className="font-mono font-bold text-lac-crimson">
                    {selectedVariant.qr_token}
                  </div>
                </div>
                <QrCodeBox value={selectedVariant.qr_token} size={72} />
              </div>
            )}
          </div>

          <div className="space-y-4 md:col-span-7">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-lac-sand px-3 py-1 text-xs font-semibold text-lac-crimson">
                {product.category_name}
              </span>
              <span className="rounded-full border border-lac-gold/50 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900">
                {LISTING_TYPE_LABEL[product.listing_type]}
              </span>
              <span className="font-mono text-xs text-lac-muted">
                {product.sku_prefix}
              </span>
            </div>

            <h2 className="font-serif text-2xl font-bold text-lac-ink">{product.name}</h2>

            <div className="grid grid-cols-2 gap-3 rounded-2xl border border-stone-200 bg-white p-4">
              <div>
                <div className="text-xs text-lac-muted">Giá bán</div>
                <div className="text-xl font-bold text-lac-crimson">
                  {canBuy ? formatVnd(product.base_price) : 'Chỉ cho thuê'}
                </div>
              </div>
              <div>
                <div className="text-xs text-lac-muted">Giá thuê theo ngày</div>
                <div className="text-xl font-bold text-lac-jade">
                  {canRent ? `${formatVnd(product.rental_price_per_day)}/ngày` : 'Không cho thuê'}
                </div>
                {canRent && (
                  <div className="text-[11px] text-lac-muted">
                    Tiền cọc giữ trang phục: {formatVnd(product.deposit_amount)}
                  </div>
                )}
              </div>
            </div>

            {product.material && (
              <div className="flex items-start gap-2 text-sm text-lac-ink">
                <Layers className="mt-0.5 h-4 w-4 shrink-0 text-lac-gold" />
                <div>
                  <span className="font-semibold">Chất liệu: </span>
                  {product.material}
                </div>
              </div>
            )}

            {product.cultural_story && (
              <div className="rounded-2xl border border-amber-200/80 bg-amber-50/70 p-3.5 text-sm leading-relaxed text-stone-700">
                <div className="mb-1 flex items-center gap-1.5 font-semibold text-lac-crimson">
                  <Sparkles className="h-4 w-4" />
                  Câu chuyện văn hóa &amp; Làng nghề Việt
                </div>
                {product.cultural_story}
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-lac-muted">
                <span>Chọn màu sắc &amp; kích cỡ</span>
                {selectedVariant && (
                  <span className="text-lac-jade">
                    Sẵn: {selectedVariant.available_qty} &bull; Thuê: {selectedVariant.rented_qty} &bull; Giặt: {selectedVariant.laundry_qty}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {product.variants.map((v) => {
                  const active = selectedVariant?.id === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        setSelectedVariant(v);
                        setQty(1);
                      }}
                      className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition ${
                        active
                          ? 'border-lac-crimson bg-red-50/70 ring-1 ring-lac-crimson'
                          : 'border-stone-200 bg-white hover:border-stone-300'
                      }`}
                    >
                      <div>
                        <div className="font-semibold text-lac-ink">
                          {v.color} &bull; Size {v.size}
                        </div>
                        <div className="font-mono text-[10px] text-lac-muted">{v.sku}</div>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          v.available_qty > 0
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-stone-100 text-stone-500'
                        }`}
                      >
                        Còn {v.available_qty}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {selectedVariant && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-lac-muted">
                <Tag className="h-3.5 w-3.5 text-lac-gold" />
                <span>Hợp dáng: {selectedVariant.body_shape_tags || 'Đa dạng'}</span>
                <span>&bull;</span>
                <span>Tông da: {selectedVariant.undertone_tags || 'Tất cả'}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <div className="flex items-center rounded-xl border border-stone-300 bg-white">
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  className="px-3 py-2 text-sm font-bold hover:text-lac-crimson"
                >
                  -
                </button>
                <span className="w-8 text-center text-sm font-semibold">{qty}</span>
                <button
                  type="button"
                  onClick={() =>
                    setQty((q) =>
                      Math.min(Math.max(1, selectedVariant?.available_qty || 1), q + 1)
                    )
                  }
                  className="px-3 py-2 text-sm font-bold hover:text-lac-crimson"
                >
                  +
                </button>
              </div>

              {canBuy && (
                <button
                  type="button"
                  onClick={handleAddSale}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-lac-crimson px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-red-900"
                >
                  <ShoppingBag className="h-4 w-4" />
                  Mua ngay ({formatVnd(product.base_price)})
                </button>
              )}

              {canRent && (
                <button
                  type="button"
                  onClick={handleAddRent}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-lac-jade px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-900"
                >
                  <CalendarClock className="h-4 w-4" />
                  Thuê đồ ({formatVnd(product.rental_price_per_day)}/ng)
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowFittingForm((s) => !s)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-lac-crimson/40 bg-white px-4 py-2.5 text-sm font-semibold text-lac-crimson transition hover:bg-lac-sand/60"
            >
              <MapPin className="h-4 w-4" />
              Đặt lịch thử đồ tại cửa hàng
            </button>

            {showFittingForm && (
              <form
                onSubmit={handleFittingSubmit}
                className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4"
              >
                <div className="text-sm font-semibold text-lac-ink">
                  Giữ sẵn mẫu {selectedVariant?.sku} để thử tại cửa hàng
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Họ và tên"
                    className="rounded-xl border border-stone-300 px-3 py-2 text-sm focus:border-lac-crimson focus:outline-none"
                  />
                  <input
                    required
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="Số điện thoại"
                    className="rounded-xl border border-stone-300 px-3 py-2 text-sm focus:border-lac-crimson focus:outline-none"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    required
                    type="datetime-local"
                    value={appointmentTime}
                    onChange={(e) => setAppointmentTime(e.target.value)}
                    className="flex-1 rounded-xl border border-stone-300 px-3 py-2 text-sm focus:border-lac-crimson focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={submittingFitting}
                    className="rounded-xl bg-lac-ink px-4 py-2 text-sm font-semibold text-white hover:bg-stone-800 disabled:opacity-60"
                  >
                    {submittingFitting ? 'Đang gửi CSKH...' : 'Xác nhận lịch thử'}
                  </button>
                </div>
              </form>
            )}

            {feedback && (
              <div
                className={`flex items-start gap-2 rounded-xl p-3 text-sm ${
                  feedback.type === 'ok'
                    ? 'bg-emerald-50 text-emerald-900'
                    : 'bg-red-50 text-red-800'
                }`}
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{feedback.text}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
