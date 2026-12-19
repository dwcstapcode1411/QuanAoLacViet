'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Layers,
  QrCode,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatVnd, LISTING_TYPE_LABEL } from '@/lib/format';
import { useApp } from '@/context/AppContext';
import { ListingType, VariantSize } from '@/types';

interface QrLookupResponse {
  variant: {
    id: number;
    sku: string;
    color: string;
    size: VariantSize;
    available_qty: number;
    rented_qty: number;
    laundry_qty: number;
    qr_token: string;
  };
  product: {
    id: number;
    sku_prefix: string;
    name: string;
    category_name: string;
    listing_type: ListingType;
    base_price: number;
    rental_price_per_day: number;
    deposit_amount: number;
    material: string | null;
    cultural_story: string | null;
    image_url: string | null;
  };
  suggested_accessories: Array<{
    product_id: number;
    product_name: string;
    listing_type: ListingType;
    base_price: number;
    rental_price_per_day: number;
    deposit_amount: number;
    image_url: string | null;
    category_name: string;
    variant_id: number;
    sku: string;
    color: string;
    size: VariantSize;
    available_qty: number;
    qr_token: string;
  }>;
}

export default function QrScanTagPage() {
  const params = useParams<{ token: string }>();
  const token = decodeURIComponent(String(params?.token || ''));
  const { user, addSaleItem, addRentalItem } = useApp();

  const [data, setData] = useState<QrLookupResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    apiFetch<QrLookupResponse>(`/api/products/qr/${encodeURIComponent(token)}`)
      .then((res) => setData(res))
      .catch((err) => setError((err as Error).message))
      .finally(() => setLoading(false));
  }, [token]);

  if (loading) {
    return (
      <div className="mx-auto max-w-md space-y-4">
        <div className="h-72 animate-pulse rounded-3xl bg-white" />
        <div className="h-40 animate-pulse rounded-3xl bg-white" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-md rounded-3xl border border-stone-200 bg-white p-8 text-center">
        <QrCode className="mx-auto h-10 w-10 text-lac-crimson" />
        <h1 className="mt-3 font-serif text-xl font-bold text-lac-ink">
          Không tìm thấy mã mác áo
        </h1>
        <p className="mt-1 text-sm text-lac-muted">{error}</p>
        <Link
          href="/"
          className="mt-4 inline-block rounded-full bg-lac-crimson px-5 py-2 text-xs font-bold text-white"
        >
          Về trang chủ Lạc Việt
        </Link>
      </div>
    );
  }

  const { product, variant, suggested_accessories } = data;
  const canBuy = product.listing_type === 'SALE_ONLY' || product.listing_type === 'BOTH';
  const canRent = product.listing_type === 'RENT_ONLY' || product.listing_type === 'BOTH';
  const isGold = user?.loyalty?.tier === 'GOLD';

  return (
    <div className="mx-auto max-w-lg space-y-5">
      <div className="flex items-center justify-between text-xs">
        <Link
          href="/"
          className="inline-flex items-center gap-1 font-bold text-lac-crimson hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Cửa hàng Lạc Việt
        </Link>
        <span className="inline-flex items-center gap-1 rounded-full bg-lac-crimson/10 px-2.5 py-1 font-mono font-bold text-lac-crimson">
          <QrCode className="h-3.5 w-3.5" />
          {variant.qr_token}
        </span>
      </div>

      {/* Mobile Garment Card */}
      <div className="overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-md">
        <div className="relative aspect-[5/4] bg-lac-sand/50">
          <img
            src={product.image_url || '/images/products/ao-tac-lac-hong.svg'}
            alt={product.name}
            className="h-full w-full object-cover"
          />
          <span className="absolute left-3 top-3 rounded-full bg-lac-crimson px-3 py-1 text-[11px] font-bold text-white shadow">
            {LISTING_TYPE_LABEL[product.listing_type]}
          </span>
          <span
            className={`absolute bottom-3 right-3 rounded-full px-3 py-1 text-xs font-bold shadow ${
              variant.available_qty > 0
                ? 'bg-lac-jade text-white'
                : 'bg-stone-700 text-white'
            }`}
          >
            {variant.available_qty > 0
              ? `Sẵn trên kệ: ${variant.available_qty} bộ`
              : 'Tạm hết trên kệ'}
          </span>
        </div>

        <div className="space-y-4 p-5">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-lac-muted">
              {product.category_name} &bull; {variant.sku}
            </div>
            <h1 className="mt-1 font-serif text-2xl font-bold text-lac-ink">
              {product.name}
            </h1>
            <div className="mt-1 text-sm font-semibold text-lac-crimson">
              Màu: {variant.color} &bull; Size: {variant.size}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 rounded-2xl bg-lac-cream p-3.5 text-sm">
            <div>
              <div className="text-[11px] text-lac-muted">Giá bán</div>
              <div className="font-bold text-lac-crimson">
                {canBuy ? formatVnd(product.base_price) : 'Chỉ cho thuê'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-lac-muted">Giá thuê / ngày</div>
              <div className="font-bold text-lac-jade">
                {canRent ? `${formatVnd(product.rental_price_per_day)}/ng` : 'Không cho thuê'}
              </div>
            </div>
          </div>

          {product.material && (
            <div className="flex items-start gap-2 text-xs font-semibold text-lac-ink">
              <Layers className="mt-0.5 h-4 w-4 shrink-0 text-lac-gold" />
              <span>Chất liệu: {product.material}</span>
            </div>
          )}

          {product.cultural_story && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs leading-relaxed text-stone-700">
              <div className="mb-1 flex items-center gap-1.5 font-bold text-lac-crimson">
                <Sparkles className="h-4 w-4 text-lac-gold" />
                Nguồn gốc &amp; Câu chuyện Làng nghề Việt
              </div>
              {product.cultural_story}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {canBuy && (
              <button
                type="button"
                disabled={variant.available_qty <= 0}
                onClick={() => {
                  addSaleItem({
                    variant_id: variant.id,
                    product_id: product.id,
                    product_name: product.name,
                    sku: variant.sku,
                    color: variant.color,
                    size: variant.size,
                    unit_price: Number(product.base_price),
                    quantity: 1,
                    max_qty: variant.available_qty,
                    image_url: product.image_url,
                  });
                  setToast(`Đã thêm "${product.name}" vào giỏ hàng.`);
                }}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-lac-crimson py-2.5 text-xs font-bold text-white disabled:opacity-50"
              >
                <ShoppingBag className="h-4 w-4" />
                Mua ngay
              </button>
            )}
            {canRent && (
              <button
                type="button"
                disabled={variant.available_qty <= 0}
                onClick={() => {
                  addRentalItem({
                    variant_id: variant.id,
                    product_id: product.id,
                    product_name: product.name,
                    sku: variant.sku,
                    color: variant.color,
                    size: variant.size,
                    daily_price: Number(product.rental_price_per_day),
                    deposit_price: isGold ? 0 : Number(product.deposit_amount),
                    quantity: 1,
                    max_qty: variant.available_qty,
                    image_url: product.image_url,
                  });
                  setToast(`Đã thêm "${product.name}" vào giỏ Thuê đồ.`);
                }}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-lac-jade py-2.5 text-xs font-bold text-white disabled:opacity-50"
              >
                <CalendarClock className="h-4 w-4" />
                Thuê mẫu này
              </button>
            )}
          </div>

          <Link
            href={`/products/${product.id}`}
            className="block w-full rounded-2xl border border-stone-300 py-2.5 text-center text-xs font-bold text-lac-ink hover:bg-stone-50"
          >
            Xem các Size &amp; Màu khác của sản phẩm &rarr;
          </Link>
        </div>
      </div>

      {toast && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs font-semibold text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Suggested Accessories */}
      {suggested_accessories.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-serif text-lg font-bold text-lac-ink">
            Phụ Kiện &amp; Trang Phục Gợi Ý Phối Kèm
          </h2>
          <div className="space-y-2.5">
            {suggested_accessories.map((acc) => {
              const accBuy =
                acc.listing_type === 'SALE_ONLY' || acc.listing_type === 'BOTH';
              return (
                <div
                  key={acc.variant_id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-3 shadow-sm"
                >
                  <Link
                    href={`/products/${acc.product_id}`}
                    className="flex items-center gap-3 min-w-0 flex-1"
                  >
                    <img
                      src={acc.image_url || '/images/products/khan-lua-van-phuc.svg'}
                      alt={acc.product_name}
                      className="h-16 w-14 shrink-0 rounded-xl object-cover"
                    />
                    <div className="min-w-0">
                      <div className="truncate font-serif text-sm font-bold text-lac-ink">
                        {acc.product_name}
                      </div>
                      <div className="text-[11px] text-lac-muted">
                        {acc.color} &bull; Size {acc.size} &bull; Còn {acc.available_qty}
                      </div>
                      <div className="text-xs font-bold text-lac-crimson">
                        {accBuy
                          ? formatVnd(acc.base_price)
                          : `Thuê ${formatVnd(acc.rental_price_per_day)}/ng`}
                      </div>
                    </div>
                  </Link>

                  <button
                    type="button"
                    onClick={() => {
                      if (accBuy) {
                        addSaleItem({
                          variant_id: acc.variant_id,
                          product_id: acc.product_id,
                          product_name: acc.product_name,
                          sku: acc.sku,
                          color: acc.color,
                          size: acc.size,
                          unit_price: Number(acc.base_price),
                          quantity: 1,
                          max_qty: acc.available_qty,
                          image_url: acc.image_url,
                        });
                      } else {
                        addRentalItem({
                          variant_id: acc.variant_id,
                          product_id: acc.product_id,
                          product_name: acc.product_name,
                          sku: acc.sku,
                          color: acc.color,
                          size: acc.size,
                          daily_price: Number(acc.rental_price_per_day),
                          deposit_price: isGold ? 0 : Number(acc.deposit_amount),
                          quantity: 1,
                          max_qty: acc.available_qty,
                          image_url: acc.image_url,
                        });
                      }
                      setToast(`Đã phối thêm "${acc.product_name}" vào giỏ hàng!`);
                    }}
                    className="shrink-0 rounded-xl bg-lac-gold px-3 py-2 text-xs font-bold text-lac-ink hover:bg-amber-400"
                  >
                    + Phối kèm
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
