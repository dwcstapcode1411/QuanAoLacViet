'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowRight,
  Award,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  MapPin,
  QrCode,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Tag,
  Trash2,
  Truck,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { apiFetch } from '@/lib/api';
import { formatVnd, TIER_LABEL } from '@/lib/format';
import { LoyaltyAccount, Promotion, SystemConfig } from '@/types';

interface CheckoutReceipt {
  order?: {
    order_code: string;
    total_amount: number;
    earned_points: number;
    tier: string | null;
  };
  rental?: {
    rental_code: string;
    total_rental_fee: number;
    total_deposit: number;
    deposit_waived: boolean;
    tracking_code?: string | null;
  };
}

export default function CartPage() {
  const {
    user,
    saleCart,
    rentalCart,
    rentalStartDate,
    rentalEndDate,
    setRentalDates,
    updateSaleQty,
    removeSaleItem,
    clearSaleCart,
    updateRentalQty,
    removeRentalItem,
    clearRentalCart,
    refreshUser,
  } = useApp();

  const [pointValueVnd, setPointValueVnd] = useState(500);
  const [earnRateVnd, setEarnRateVnd] = useState(10000);
  const [liveLoyalty, setLiveLoyalty] = useState<LoyaltyAccount | null>(user?.loyalty || null);
  const [activePromos, setActivePromos] = useState<Promotion[]>([]);

  // Contact, delivery & payment
  const [recipientName, setRecipientName] = useState(user?.full_name || '');
  const [recipientPhone, setRecipientPhone] = useState(user?.phone || '');
  const [shippingAddress, setShippingAddress] = useState(
    '128 Phố Huế, Hai Bà Trưng, Hà Nội'
  );
  const [rentalDeliveryType, setRentalDeliveryType] = useState<
    'HOME_DELIVERY' | 'STORE_PICKUP'
  >('HOME_DELIVERY');
  const [paymentMethod, setPaymentMethod] = useState<'QR_TRANSFER' | 'COD'>('QR_TRANSFER');

  // Holiday promo state
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<Promotion | null>(null);
  const [salePromoDiscount, setSalePromoDiscount] = useState(0);
  const [rentalPromoDiscount, setRentalPromoDiscount] = useState(0);
  const [promoBusy, setPromoBusy] = useState(false);

  // Loyalty points switch
  const [usePoints, setUsePoints] = useState(false);
  const [desiredPoints, setDesiredPoints] = useState(0);

  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [receipt, setReceipt] = useState<CheckoutReceipt | null>(null);

  useEffect(() => {
    if (user?.full_name && !recipientName) setRecipientName(user.full_name);
    if (user?.phone && !recipientPhone) setRecipientPhone(user.phone);
    if (user?.loyalty) setLiveLoyalty(user.loyalty);
  }, [user, recipientName, recipientPhone]);

  useEffect(() => {
    apiFetch<{ config: SystemConfig }>('/api/loyalty/config')
      .then((res) => {
        if (res.config) {
          setPointValueVnd(Number(res.config.loyalty_point_value_vnd || 500));
          setEarnRateVnd(Number(res.config.loyalty_earn_rate_vnd || 10000));
        }
      })
      .catch(() => {});

    apiFetch<{ promotions: Promotion[] }>('/api/promotions/active')
      .then((res) => setActivePromos(res.promotions || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) {
      setLiveLoyalty(null);
      setUsePoints(false);
      setDesiredPoints(0);
      return;
    }
    apiFetch<{
      account: LoyaltyAccount | null;
      rules?: { redeem_value_vnd: number; earn_step_vnd: number };
    }>('/api/loyalty/me')
      .then((res) => {
        if (res.account) setLiveLoyalty(res.account);
        if (res.rules?.redeem_value_vnd) {
          setPointValueVnd(Number(res.rules.redeem_value_vnd));
        }
        if (res.rules?.earn_step_vnd) {
          setEarnRateVnd(Number(res.rules.earn_step_vnd));
        }
      })
      .catch(() => {});
  }, [user]);

  const saleSubtotal = useMemo(
    () => saleCart.reduce((s, item) => s + item.unit_price * item.quantity, 0),
    [saleCart]
  );

  const rentalDays = useMemo(() => {
    const s = new Date(rentalStartDate).getTime();
    const e = new Date(rentalEndDate).getTime();
    if (Number.isNaN(s) || Number.isNaN(e) || e < s) return 1;
    return Math.max(1, Math.round((e - s) / 86400000));
  }, [rentalStartDate, rentalEndDate]);

  const rentalSubtotal = useMemo(
    () =>
      rentalCart.reduce(
        (s, item) => s + item.daily_price * rentalDays * item.quantity,
        0
      ),
    [rentalCart, rentalDays]
  );

  const rawDeposit = useMemo(
    () => rentalCart.reduce((s, item) => s + item.deposit_price * item.quantity, 0),
    [rentalCart]
  );

  const isGoldTier = liveLoyalty?.tier === 'GOLD';
  const effectiveDeposit = isGoldTier ? 0 : rawDeposit;

  // Validate active applied promo whenever cart subtotals change
  const evaluatePromo = async (codeRaw: string) => {
    const cleanCode = codeRaw.trim().toUpperCase();
    if (!cleanCode) {
      setAppliedPromo(null);
      setSalePromoDiscount(0);
      setRentalPromoDiscount(0);
      return;
    }
    setPromoBusy(true);
    setMessage(null);
    try {
      const promoMeta = activePromos.find((p) => p.code.toUpperCase() === cleanCode) || null;
      let sDisc = 0;
      let rDisc = 0;
      let matchedPromoMeta: Promotion | null = promoMeta;
      let lastError = '';

      if (saleCart.length > 0) {
        try {
          const res = await apiFetch<{
            promotion: { code: string; name: string; discountAmount: number };
          }>('/api/promotions/validate', {
            method: 'POST',
            body: JSON.stringify({
              code: cleanCode,
              subtotal: saleSubtotal,
              scope: 'SALE',
            }),
          });
          sDisc = Number(res.promotion.discountAmount || 0);
          if (!matchedPromoMeta) {
            matchedPromoMeta = {
              id: 0,
              code: res.promotion.code,
              name: res.promotion.name,
              holiday_theme: null,
              description: null,
              discount_type: 'FIXED_AMOUNT',
              discount_value: sDisc,
              min_order_amount: 0,
              applicable_to: 'SALE',
              start_date: '',
              end_date: '',
              is_active: true,
            };
          }
        } catch (err) {
          lastError = (err as Error).message;
        }
      }

      if (rentalCart.length > 0) {
        // Avoid double-applying a FIXED_AMOUNT code to both Sale and Rental simultaneously
        const skipFixedDuplicate =
          sDisc > 0 && promoMeta?.discount_type === 'FIXED_AMOUNT';
        if (!skipFixedDuplicate) {
          try {
            const res = await apiFetch<{
              promotion: { code: string; name: string; discountAmount: number };
            }>('/api/promotions/validate', {
              method: 'POST',
              body: JSON.stringify({
                code: cleanCode,
                subtotal: rentalSubtotal,
                scope: 'RENTAL',
              }),
            });
            rDisc = Number(res.promotion.discountAmount || 0);
            if (!matchedPromoMeta) {
              matchedPromoMeta = {
                id: 0,
                code: res.promotion.code,
                name: res.promotion.name,
                holiday_theme: null,
                description: null,
                discount_type: 'FIXED_AMOUNT',
                discount_value: rDisc,
                min_order_amount: 0,
                applicable_to: 'RENTAL',
                start_date: '',
                end_date: '',
                is_active: true,
              };
            }
          } catch (err) {
            if (!sDisc) lastError = (err as Error).message;
          }
        }
      }

      if (sDisc === 0 && rDisc === 0) {
        setAppliedPromo(null);
        setSalePromoDiscount(0);
        setRentalPromoDiscount(0);
        setMessage({
          type: 'err',
          text: lastError || `Mã "${cleanCode}" chưa đủ điều kiện áp dụng cho giỏ hàng.`,
        });
        return;
      }

      setAppliedPromo(matchedPromoMeta);
      setPromoInput(cleanCode);
      setSalePromoDiscount(sDisc);
      setRentalPromoDiscount(rDisc);
      setMessage({
        type: 'ok',
        text: `Đã áp dụng mã ưu đãi ${cleanCode}: giảm tổng ${formatVnd(sDisc + rDisc)}.`,
      });
    } finally {
      setPromoBusy(false);
    }
  };

  useEffect(() => {
    if (!appliedPromo) return;
    // Recalculate automatically if cart values changed
    const timer = setTimeout(() => {
      if (saleCart.length === 0 && rentalCart.length === 0) {
        setAppliedPromo(null);
        setSalePromoDiscount(0);
        setRentalPromoDiscount(0);
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [appliedPromo, saleCart.length, rentalCart.length]);

  const saleAfterPromo = Math.max(0, saleSubtotal - salePromoDiscount);
  const rentalAfterPromo = Math.max(0, rentalSubtotal - rentalPromoDiscount);
  const combinedAfterPromo = saleAfterPromo + rentalAfterPromo;

  const availablePoints = Number(liveLoyalty?.points_balance || 0);
  const maxUsablePoints = useMemo(() => {
    if (!user || availablePoints <= 0 || pointValueVnd <= 0) return 0;
    const capByMoney = Math.floor(combinedAfterPromo / pointValueVnd);
    return Math.max(0, Math.min(availablePoints, capByMoney));
  }, [user, availablePoints, combinedAfterPromo, pointValueVnd]);

  useEffect(() => {
    if (usePoints) {
      setDesiredPoints((prev) =>
        prev > 0 ? Math.min(prev, maxUsablePoints) : maxUsablePoints
      );
    } else {
      setDesiredPoints(0);
    }
  }, [usePoints, maxUsablePoints]);

  // Split redeemed points cleanly between Sale and Rental orders
  const effectivePoints = usePoints ? Math.min(desiredPoints, maxUsablePoints) : 0;
  const maxSalePoints =
    saleCart.length > 0 ? Math.floor(saleAfterPromo / pointValueVnd) : 0;
  const pointsForSale = Math.min(effectivePoints, maxSalePoints);
  const maxRentalPoints =
    rentalCart.length > 0 ? Math.floor(rentalAfterPromo / pointValueVnd) : 0;
  const pointsForRental = Math.min(
    Math.max(0, effectivePoints - pointsForSale),
    maxRentalPoints
  );

  const saleFinalTotal = Math.max(0, saleAfterPromo - pointsForSale * pointValueVnd);
  const rentalFinalFee = Math.max(0, rentalAfterPromo - pointsForRental * pointValueVnd);
  const combinedPayableTotal = saleFinalTotal + rentalFinalFee + effectiveDeposit;
  const estimatedEarnedPoints = Math.floor(
    (saleFinalTotal + rentalFinalFee) / Math.max(1, earnRateVnd)
  );

  const handleCombinedCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saleCart.length === 0 && rentalCart.length === 0) return;
    setMessage(null);
    setReceipt(null);

    const hasRental = rentalCart.length > 0;
    const cleanName = recipientName.trim() || user?.full_name || '';
    const cleanPhone = recipientPhone.trim() || user?.phone || '';

    if ((hasRental || !user) && (!cleanName || !cleanPhone)) {
      setMessage({
        type: 'err',
        text: 'Vui lòng nhập đầy đủ Họ tên và Số điện thoại người nhận để hoàn tất đơn.',
      });
      return;
    }

    if (
      (saleCart.length > 0 || rentalDeliveryType === 'HOME_DELIVERY') &&
      !shippingAddress.trim()
    ) {
      setMessage({
        type: 'err',
        text: 'Vui lòng nhập địa chỉ giao nhận hàng.',
      });
      return;
    }

    setCheckoutBusy(true);
    const nextReceipt: CheckoutReceipt = {};
    const errors: string[] = [];

    try {
      // 1. Submit Sale Order if present
      if (saleCart.length > 0) {
        try {
          const fullAddress =
            cleanName && cleanPhone
              ? `${cleanName} (${cleanPhone}) - ${shippingAddress.trim()}`
              : shippingAddress.trim();
          const orderRes = await apiFetch<{
            order_code: string;
            total_amount: number;
            earned_points: number;
            tier: string | null;
          }>('/api/orders', {
            method: 'POST',
            body: JSON.stringify({
              items: saleCart.map((i) => ({
                variant_id: i.variant_id,
                quantity: i.quantity,
              })),
              channel: 'ONLINE_WEB',
              payment_method: paymentMethod,
              promotion_code: salePromoDiscount > 0 ? appliedPromo?.code : undefined,
              points_redeemed: pointsForSale,
              shipping_address: fullAddress,
            }),
          });
          nextReceipt.order = orderRes;
          clearSaleCart();
        } catch (err) {
          errors.push(`Đơn mua hàng: ${(err as Error).message}`);
        }
      }

      // 2. Submit Rental Contract if present
      if (rentalCart.length > 0) {
        try {
          const rentalRes = await apiFetch<{
            rental_code: string;
            total_rental_fee: number;
            total_deposit: number;
            deposit_waived: boolean;
            shipment?: { tracking_code?: string | null } | null;
          }>('/api/rentals', {
            method: 'POST',
            body: JSON.stringify({
              items: rentalCart.map((i) => ({
                variant_id: i.variant_id,
                quantity: i.quantity,
              })),
              customer_name: cleanName,
              customer_phone: cleanPhone,
              channel: 'ONLINE_WEB',
              start_date: rentalStartDate,
              end_date: rentalEndDate,
              promotion_code: rentalPromoDiscount > 0 ? appliedPromo?.code : undefined,
              points_redeemed: pointsForRental,
              delivery_type: rentalDeliveryType,
              is_delivery: rentalDeliveryType === 'HOME_DELIVERY',
              shipping_address:
                rentalDeliveryType === 'HOME_DELIVERY'
                  ? shippingAddress.trim()
                  : 'Nhận trực tiếp tại cửa hàng Lạc Việt (128 Phố Huế)',
            }),
          });
          nextReceipt.rental = {
            rental_code: rentalRes.rental_code,
            total_rental_fee: rentalRes.total_rental_fee,
            total_deposit: rentalRes.total_deposit,
            deposit_waived: rentalRes.deposit_waived,
            tracking_code: rentalRes.shipment?.tracking_code || null,
          };
          clearRentalCart();
        } catch (err) {
          errors.push(`Phiếu thuê đồ: ${(err as Error).message}`);
        }
      }

      await refreshUser();
      if (nextReceipt.order || nextReceipt.rental) {
        setReceipt(nextReceipt);
        setAppliedPromo(null);
        setPromoInput('');
        setSalePromoDiscount(0);
        setRentalPromoDiscount(0);
        setUsePoints(false);
        setDesiredPoints(0);
      }

      if (errors.length > 0) {
        setMessage({ type: 'err', text: errors.join(' | ') });
      } else {
        setMessage({
          type: 'ok',
          text: 'Thanh toán thành công! Đơn hàng & phiếu thuê đã được ghi nhận vào hệ thống Lạc Việt.',
        });
      }
    } finally {
      setCheckoutBusy(false);
    }
  };

  const isEmpty = saleCart.length === 0 && rentalCart.length === 0;

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-stone-200 pb-5">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-lac-sand px-3 py-1 text-xs font-semibold text-lac-crimson">
            <Sparkles className="h-3.5 w-3.5 text-lac-gold" />
            Thanh toán Mua &amp; Thuê tiện lợi
          </span>
          <h1 className="mt-2 font-serif text-3xl font-bold text-lac-crimson">
            Giỏ Hàng &amp; Thanh Toán Lạc Việt
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            Thanh toán cùng lúc sản phẩm mua sắm và đơn thuê trang phục, áp dụng mã ưu đãi và điểm thành viên.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/" className="btn-outline text-xs">
            + Tiếp tục chọn đồ
          </Link>
          <Link href="/tracking" className="btn-outline text-xs">
            <Truck className="h-3.5 w-3.5" />
            Tra cứu đơn &amp; Shipper
          </Link>
        </div>
      </div>

      {message && (
        <div
          className={`flex items-start gap-2.5 rounded-xl border p-4 text-sm font-medium ${
            message.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          {message.type === 'ok' ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
          ) : (
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" />
          )}
          <div className="flex-1">{message.text}</div>
        </div>
      )}

      {receipt && (
        <div className="rounded-2xl border-2 border-emerald-300 bg-emerald-50/70 p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-serif text-xl font-bold text-emerald-900">
                Xác Nhận Đơn Hàng Thành Công
              </h2>
              <p className="text-xs text-emerald-800">
                Bạn có thể theo dõi trạng thái đóng gói, giao vận Shipper và hạn trả đồ ngay tại mục Hành trình.
              </p>
            </div>
            <div className="flex gap-2">
              <Link href="/tracking" className="btn-primary text-xs">
                <Truck className="h-4 w-4" />
                Theo dõi Hành trình Đơn
              </Link>
              {user && (
                <Link href="/profile" className="btn-outline text-xs">
                  Xem Thẻ Thành Viên
                </Link>
              )}
            </div>
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {receipt.order && (
              <div className="rounded-xl border border-emerald-200 bg-white p-4 text-sm">
                <div className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                  Đơn hàng Mua sắm
                </div>
                <div className="mt-1 font-mono text-base font-bold text-lac-crimson">
                  {receipt.order.order_code}
                </div>
                <div className="mt-2 flex items-center justify-between text-xs text-stone-600">
                  <span>Tổng thanh toán:</span>
                  <strong className="text-sm text-lac-ink">
                    {formatVnd(receipt.order.total_amount)}
                  </strong>
                </div>
                {receipt.order.earned_points > 0 && (
                  <div className="mt-1 text-xs font-semibold text-emerald-700">
                    +{receipt.order.earned_points} điểm thưởng đã cộng vào thẻ{' '}
                    {receipt.order.tier || ''}
                  </div>
                )}
              </div>
            )}
            {receipt.rental && (
              <div className="rounded-xl border border-emerald-200 bg-white p-4 text-sm">
                <div className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                  Hợp đồng Thuê trang phục
                </div>
                <div className="mt-1 font-mono text-base font-bold text-amber-800">
                  {receipt.rental.rental_code}
                </div>
                <div className="mt-2 space-y-1 text-xs text-stone-600">
                  <div className="flex justify-between">
                    <span>Phí thuê ({rentalDays} ngày):</span>
                    <strong className="text-lac-ink">
                      {formatVnd(receipt.rental.total_rental_fee)}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Tiền cọc:</span>
                    <strong className="text-lac-ink">
                      {receipt.rental.deposit_waived
                        ? '0đ (Miễn cọc hạng Vàng)'
                        : formatVnd(receipt.rental.total_deposit)}
                    </strong>
                  </div>
                  {receipt.rental.tracking_code && (
                    <div className="flex justify-between text-lac-crimson">
                      <span>Mã vận đơn giao tận nơi:</span>
                      <strong className="font-mono">{receipt.rental.tracking_code}</strong>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {isEmpty ? (
        <div className="card-lac p-12 text-center">
          <ShoppingBag className="mx-auto h-12 w-12 text-stone-300" />
          <p className="mt-3 font-serif text-xl font-bold text-lac-crimson">
            Giỏ hàng Lạc Việt đang trống
          </p>
          <p className="mt-1 text-sm text-stone-500">
            Khám phá bộ sưu tập Cổ phục &amp; Thời trang ứng dụng Việt hoặc nhờ AI Stylist gợi ý set đồ vừa vặn.
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <Link href="/" className="btn-primary">
              Khám phá Cửa hàng
            </Link>
            <Link href="/stylist" className="btn-outline">
              Trợ lý AI Stylist
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleCombinedCheckout} className="grid gap-8 lg:grid-cols-12">
          {/* Left 7 cols: Items & Shipping Details */}
          <div className="space-y-6 lg:col-span-7">
            {/* 1. Sale Cart */}
            {saleCart.length > 0 && (
              <div className="card-lac p-5 sm:p-6">
                <div className="flex items-center justify-between border-b border-stone-200 pb-3">
                  <h2 className="flex items-center gap-2 font-serif text-lg font-bold text-lac-crimson">
                    <ShoppingBag className="h-5 w-5" />
                    Sản phẩm Mua sắm ({saleCart.length})
                  </h2>
                  <button
                    type="button"
                    onClick={clearSaleCart}
                    className="text-xs font-medium text-stone-500 hover:text-lac-crimson"
                  >
                    Xóa nhóm mua
                  </button>
                </div>
                <div className="mt-4 divide-y divide-stone-100">
                  {saleCart.map((item) => (
                    <div
                      key={item.variant_id}
                      className="flex items-center justify-between gap-3 py-3"
                    >
                      <div className="flex items-center gap-3">
                        <Link
                          href={`/products/${item.product_id}`}
                          className="h-16 w-14 shrink-0 overflow-hidden rounded-lg border border-stone-200 bg-lac-sand"
                        >
                          {item.image_url ? (
                            <img
                              src={item.image_url}
                              alt={item.product_name}
                              className="h-full w-full object-cover"
                            />
                          ) : null}
                        </Link>
                        <div>
                          <Link
                            href={`/products/${item.product_id}`}
                            className="text-sm font-semibold text-lac-ink hover:text-lac-crimson"
                          >
                            {item.product_name}
                          </Link>
                          <div className="text-xs text-stone-500">
                            {item.color} • Size {item.size} •{' '}
                            <span className="font-mono">{item.sku}</span>
                          </div>
                          <div className="mt-1 text-xs font-bold text-lac-crimson">
                            {formatVnd(item.unit_price)} / sản phẩm
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          max={item.max_qty}
                          value={item.quantity}
                          onChange={(e) =>
                            updateSaleQty(item.variant_id, Number(e.target.value))
                          }
                          className="w-14 rounded-lg border border-stone-300 px-2 py-1 text-center text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => removeSaleItem(item.variant_id)}
                          className="rounded-lg p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-600"
                          title="Xóa sản phẩm"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 2. Rental Cart */}
            {rentalCart.length > 0 && (
              <div className="card-lac p-5 sm:p-6">
                <div className="flex items-center justify-between border-b border-stone-200 pb-3">
                  <h2 className="flex items-center gap-2 font-serif text-lg font-bold text-amber-800">
                    <CalendarClock className="h-5 w-5" />
                    Trang phục Thuê theo Ngày ({rentalCart.length})
                  </h2>
                  <button
                    type="button"
                    onClick={clearRentalCart}
                    className="text-xs font-medium text-stone-500 hover:text-lac-crimson"
                  >
                    Xóa nhóm thuê
                  </button>
                </div>

                {/* Shared Rental Date Picker */}
                <div className="mt-4 grid gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 sm:grid-cols-3">
                  <div>
                    <label className="label-lac">Ngày nhận trang phục</label>
                    <input
                      type="date"
                      value={rentalStartDate}
                      onChange={(e) => setRentalDates(e.target.value, rentalEndDate)}
                      className="input-lac text-xs"
                    />
                  </div>
                  <div>
                    <label className="label-lac">Ngày trả dự kiến</label>
                    <input
                      type="date"
                      min={rentalStartDate}
                      value={rentalEndDate}
                      onChange={(e) => setRentalDates(rentalStartDate, e.target.value)}
                      className="input-lac text-xs"
                    />
                  </div>
                  <div className="flex flex-col justify-center">
                    <div className="text-xs text-stone-500">Thời gian thuê</div>
                    <div className="text-base font-bold text-amber-900">{rentalDays} ngày</div>
                  </div>
                </div>

                {isGoldTier && (
                  <div className="mt-3 flex items-center gap-2 rounded-xl border border-yellow-300 bg-yellow-50 px-3.5 py-2.5 text-xs font-semibold text-yellow-900">
                    <Award className="h-4 w-4 shrink-0 text-lac-gold" />
                    Đặc quyền Thành viên Vàng (GOLD): Miễn 100% tiền cọc ({formatVnd(rawDeposit)}) khi thuê đồ!
                  </div>
                )}

                <div className="mt-4 divide-y divide-stone-100">
                  {rentalCart.map((item) => (
                    <div
                      key={item.variant_id}
                      className="flex items-center justify-between gap-3 py-3"
                    >
                      <div className="flex items-center gap-3">
                        <Link
                          href={`/products/${item.product_id}`}
                          className="h-16 w-14 shrink-0 overflow-hidden rounded-lg border border-stone-200 bg-lac-sand"
                        >
                          {item.image_url ? (
                            <img
                              src={item.image_url}
                              alt={item.product_name}
                              className="h-full w-full object-cover"
                            />
                          ) : null}
                        </Link>
                        <div>
                          <Link
                            href={`/products/${item.product_id}`}
                            className="text-sm font-semibold text-lac-ink hover:text-lac-crimson"
                          >
                            {item.product_name}
                          </Link>
                          <div className="text-xs text-stone-500">
                            {item.color} • Size {item.size} •{' '}
                            <span className="font-mono">{item.sku}</span>
                          </div>
                          <div className="mt-1 flex flex-wrap gap-2 text-xs">
                            <span className="font-bold text-amber-800">
                              {formatVnd(item.daily_price)}/ngày ({rentalDays} ngày ={' '}
                              {formatVnd(item.daily_price * rentalDays * item.quantity)})
                            </span>
                            <span className="text-stone-500">
                              • Cọc:{' '}
                              {isGoldTier ? (
                                <span className="font-semibold text-emerald-700">0đ</span>
                              ) : (
                                formatVnd(item.deposit_price * item.quantity)
                              )}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          max={item.max_qty}
                          value={item.quantity}
                          onChange={(e) =>
                            updateRentalQty(item.variant_id, Number(e.target.value))
                          }
                          className="w-14 rounded-lg border border-stone-300 px-2 py-1 text-center text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => removeRentalItem(item.variant_id)}
                          className="rounded-lg p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-600"
                          title="Xóa sản phẩm thuê"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Rental pickup vs home delivery */}
                <div className="mt-4 border-t border-stone-200 pt-4">
                  <div className="label-lac">Hình thức nhận trang phục thuê</div>
                  <div className="mt-1 grid gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setRentalDeliveryType('HOME_DELIVERY')}
                      className={`flex items-center gap-2.5 rounded-xl border p-3 text-left text-xs transition ${
                        rentalDeliveryType === 'HOME_DELIVERY'
                          ? 'border-lac-crimson bg-lac-sand font-semibold text-lac-crimson'
                          : 'border-stone-200 bg-white text-stone-700 hover:border-lac-gold'
                      }`}
                    >
                      <Truck className="h-4 w-4 shrink-0" />
                      <div>
                        <div>Shipper giao tận nơi</div>
                        <div className="text-[11px] font-normal text-stone-500">
                          Tự động tạo mã vận đơn theo dõi
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRentalDeliveryType('STORE_PICKUP')}
                      className={`flex items-center gap-2.5 rounded-xl border p-3 text-left text-xs transition ${
                        rentalDeliveryType === 'STORE_PICKUP'
                          ? 'border-lac-crimson bg-lac-sand font-semibold text-lac-crimson'
                          : 'border-stone-200 bg-white text-stone-700 hover:border-lac-gold'
                      }`}
                    >
                      <Store className="h-4 w-4 shrink-0" />
                      <div>
                        <div>Nhận tại cửa hàng</div>
                        <div className="text-[11px] font-normal text-stone-500">
                          128 Phố Huế, Hai Bà Trưng, Hà Nội
                        </div>
                      </div>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* 3. Customer info & Shipping & Payment method */}
            <div className="card-lac space-y-4 p-5 sm:p-6">
              <h2 className="flex items-center gap-2 font-serif text-lg font-bold text-lac-crimson">
                <MapPin className="h-5 w-5" />
                Thông Tin Giao Nhận &amp; Thanh Toán
              </h2>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="label-lac">Họ tên người nhận</label>
                  <input
                    required
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    placeholder="Nguyễn Thị Mai"
                    className="input-lac"
                  />
                </div>
                <div>
                  <label className="label-lac">Số điện thoại liên hệ</label>
                  <input
                    required
                    value={recipientPhone}
                    onChange={(e) => setRecipientPhone(e.target.value)}
                    placeholder="09xx xxx xxx"
                    className="input-lac"
                  />
                </div>
              </div>

              <div>
                <label className="label-lac">Địa chỉ giao hàng chi tiết</label>
                <input
                  required
                  value={shippingAddress}
                  onChange={(e) => setShippingAddress(e.target.value)}
                  placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh/thành..."
                  className="input-lac"
                />
              </div>

              <div>
                <div className="label-lac">Phương thức thanh toán (Áp dụng cho đơn Mua)</div>
                <div className="mt-1.5 grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('QR_TRANSFER')}
                    className={`flex items-center gap-3 rounded-xl border p-3.5 text-left transition ${
                      paymentMethod === 'QR_TRANSFER'
                        ? 'border-lac-crimson bg-lac-sand text-lac-crimson shadow-sm'
                        : 'border-stone-200 bg-white text-stone-700 hover:border-lac-gold'
                    }`}
                  >
                    <QrCode className="h-5 w-5 shrink-0" />
                    <div>
                      <div className="text-sm font-bold">Chuyển khoản QR</div>
                      <div className="text-xs text-stone-500">
                        Xác nhận thanh toán trực tuyến tức thì
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('COD')}
                    className={`flex items-center gap-3 rounded-xl border p-3.5 text-left transition ${
                      paymentMethod === 'COD'
                        ? 'border-lac-crimson bg-lac-sand text-lac-crimson shadow-sm'
                        : 'border-stone-200 bg-white text-stone-700 hover:border-lac-gold'
                    }`}
                  >
                    <CreditCard className="h-5 w-5 shrink-0" />
                    <div>
                      <div className="text-sm font-bold">Thu hộ khi giao (COD)</div>
                      <div className="text-xs text-stone-500">
                        Thanh toán tiền mặt cho Shipper Lạc Việt
                      </div>
                    </div>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right 5 cols: Promo + Loyalty Points Switch + Unified Summary */}
          <div className="space-y-6 lg:col-span-5">
            <div className="card-lac sticky top-20 space-y-5 border-lac-gold/40 p-5 sm:p-6">
              <h2 className="font-serif text-xl font-bold text-lac-crimson">
                Ưu Đãi &amp; Tổng Kết Thanh Toán
              </h2>

              {/* Holiday Promotion Selector */}
              <div className="rounded-xl border border-stone-200 bg-lac-cream/70 p-4">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-lac-crimson">
                  <Tag className="h-4 w-4 text-lac-gold" />
                  Mã Ưu Đãi Ngày Lễ Đặc Biệt
                </div>

                {activePromos.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {activePromos.map((p) => {
                      const selected = appliedPromo?.code === p.code;
                      return (
                        <button
                          key={p.code}
                          type="button"
                          onClick={() => evaluatePromo(p.code)}
                          disabled={promoBusy}
                          className={`rounded-lg border px-2.5 py-1 text-left text-[11px] transition ${
                            selected
                              ? 'border-lac-crimson bg-lac-crimson font-semibold text-white'
                              : 'border-lac-gold/40 bg-white text-lac-ink hover:border-lac-crimson'
                          }`}
                          title={p.description || p.name}
                        >
                          <div className="font-mono font-bold">{p.code}</div>
                          <div className="opacity-85">
                            {p.discount_type === 'PERCENT'
                              ? `-${Number(p.discount_value)}%`
                              : `-${formatVnd(p.discount_value)}`}
                            {p.applicable_to === 'RENTAL' ? ' (Thuê)' : ''}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="mt-3 flex gap-2">
                  <input
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                    placeholder="Nhập mã (VD: TETLACVIET, KYYEU2026)"
                    className="input-lac flex-1 text-xs uppercase"
                  />
                  <button
                    type="button"
                    disabled={promoBusy || !promoInput.trim()}
                    onClick={() => evaluatePromo(promoInput)}
                    className="btn-outline px-3 py-2 text-xs"
                  >
                    {promoBusy ? '...' : 'Áp dụng'}
                  </button>
                </div>

                {appliedPromo && (salePromoDiscount > 0 || rentalPromoDiscount > 0) && (
                  <div className="mt-2 flex items-center justify-between rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs text-emerald-800">
                    <span>
                      Đang áp dụng <strong>{appliedPromo.code}</strong> (-
                      {formatVnd(salePromoDiscount + rentalPromoDiscount)})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setAppliedPromo(null);
                        setPromoInput('');
                        setSalePromoDiscount(0);
                        setRentalPromoDiscount(0);
                      }}
                      className="font-semibold underline"
                    >
                      Bỏ
                    </button>
                  </div>
                )}
              </div>

              {/* Loyalty Points Toggle */}
              <div className="rounded-xl border border-stone-200 bg-white p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-1.5 text-sm font-bold text-lac-ink">
                      <Award className="h-4 w-4 text-lac-gold" />
                      Dùng điểm tích lũy giảm giá
                    </div>
                    <p className="mt-0.5 text-xs text-stone-500">
                      Quy đổi: <strong>1 điểm = {formatVnd(pointValueVnd)}</strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={usePoints}
                    disabled={!user || availablePoints === 0 || maxUsablePoints === 0}
                    onClick={() => setUsePoints((prev) => !prev)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                      usePoints ? 'bg-lac-crimson' : 'bg-stone-300'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                        usePoints ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {user && liveLoyalty ? (
                  <div className="mt-3 space-y-2 border-t border-stone-100 pt-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-stone-600">
                        Hạng{' '}
                        <strong className="text-lac-crimson">
                          {TIER_LABEL[liveLoyalty.tier].label}
                        </strong>
                      </span>
                      <span className="font-semibold text-lac-ink">
                        Khả dụng: {availablePoints.toLocaleString('vi-VN')} điểm (
                        {formatVnd(availablePoints * pointValueVnd)})
                      </span>
                    </div>

                    {usePoints && maxUsablePoints > 0 && (
                      <div className="space-y-1.5 rounded-lg bg-lac-sand/70 p-2.5">
                        <div className="flex items-center justify-between font-medium text-lac-crimson">
                          <span>Số điểm sử dụng: {effectivePoints} điểm</span>
                          <span>-{formatVnd(effectivePoints * pointValueVnd)}</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={maxUsablePoints}
                          value={effectivePoints}
                          onChange={(e) => setDesiredPoints(Number(e.target.value))}
                          className="w-full accent-lac-crimson"
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="mt-2.5 text-xs text-stone-500">
                    <Link
                      href="/profile"
                      className="font-semibold text-lac-crimson underline"
                    >
                      Đăng nhập Thẻ Thành Viên
                    </Link>{' '}
                    để dùng điểm tích lũy, tích điểm sau đơn và hưởng miễn cọc hạng Vàng.
                  </div>
                )}
              </div>

              {/* Price Breakdown */}
              <div className="space-y-2.5 border-t border-stone-200 pt-4 text-sm">
                {saleCart.length > 0 && (
                  <>
                    <div className="flex justify-between text-stone-600">
                      <span>Tạm tính Mua hàng ({saleCart.length} mẫu):</span>
                      <span>{formatVnd(saleSubtotal)}</span>
                    </div>
                    {salePromoDiscount > 0 && (
                      <div className="flex justify-between text-emerald-700">
                        <span>Ưu đãi lễ hội (Mua):</span>
                        <span>-{formatVnd(salePromoDiscount)}</span>
                      </div>
                    )}
                    {pointsForSale > 0 && (
                      <div className="flex justify-between text-emerald-700">
                        <span>Đổi {pointsForSale} điểm (Mua):</span>
                        <span>-{formatVnd(pointsForSale * pointValueVnd)}</span>
                      </div>
                    )}
                  </>
                )}

                {rentalCart.length > 0 && (
                  <>
                    <div className="flex justify-between text-stone-600">
                      <span>Tạm tính Phí thuê ({rentalDays} ngày):</span>
                      <span>{formatVnd(rentalSubtotal)}</span>
                    </div>
                    {rentalPromoDiscount > 0 && (
                      <div className="flex justify-between text-emerald-700">
                        <span>Ưu đãi lễ hội (Thuê):</span>
                        <span>-{formatVnd(rentalPromoDiscount)}</span>
                      </div>
                    )}
                    {pointsForRental > 0 && (
                      <div className="flex justify-between text-emerald-700">
                        <span>Đổi {pointsForRental} điểm (Thuê):</span>
                        <span>-{formatVnd(pointsForRental * pointValueVnd)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-stone-600">
                      <span>Tiền cọc thuê trang phục:</span>
                      {isGoldTier ? (
                        <span className="font-semibold text-emerald-700">
                          0đ (Miễn cọc Vàng)
                        </span>
                      ) : (
                        <span className="font-medium text-lac-ink">
                          {formatVnd(effectiveDeposit)}
                        </span>
                      )}
                    </div>
                  </>
                )}

                <div className="flex items-baseline justify-between border-t border-stone-200 pt-3">
                  <span className="font-serif text-base font-bold text-lac-ink">
                    Tổng thanh toán:
                  </span>
                  <span className="font-serif text-2xl font-bold text-lac-crimson">
                    {formatVnd(combinedPayableTotal)}
                  </span>
                </div>

                {user && estimatedEarnedPoints > 0 && (
                  <div className="flex items-center justify-between text-xs text-stone-500">
                    <span className="flex items-center gap-1">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                      Dự kiến tích thưởng sau đơn:
                    </span>
                    <strong className="text-emerald-700">
                      +{estimatedEarnedPoints} điểm (chưa gồm hệ số hạng)
                    </strong>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={checkoutBusy}
                className="btn-primary w-full py-3.5 text-base shadow-md disabled:opacity-60"
              >
                {checkoutBusy ? (
                  'Đang xử lý giao dịch...'
                ) : (
                  <>
                    <span>
                      {saleCart.length > 0 && rentalCart.length > 0
                        ? 'Xác nhận Thanh toán Mua & Thuê'
                        : saleCart.length > 0
                        ? 'Xác nhận Đặt Mua Ngay'
                        : 'Xác nhận Đặt Thuê Trang Phục'}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
