'use client';

import React from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Package,
  Phone,
  ShoppingBag,
  ShieldCheck,
  Truck,
  XCircle,
} from 'lucide-react';
import {
  formatDateOnly,
  formatDateTime,
  formatVnd,
  PAYMENT_METHOD_LABEL,
} from '@/lib/format';
import { OrderRecord, RentalRecord, ShipmentRecord } from '@/types';

interface OrderTrackingListProps {
  orders: OrderRecord[];
  rentals: RentalRecord[];
  onCancelRental?: (rentalId: number) => void;
  showOrders?: boolean;
  showRentals?: boolean;
  emptyText?: string;
}

const STEPS = [
  'Chờ kho đóng gói',
  'Shipper đã lấy hàng',
  'Đang giao',
  'Hoàn tất',
];

function resolveOrderStep(order: OrderRecord): {
  currentStep: number;
  isDone: boolean;
  isFailed: boolean;
  isCancelled: boolean;
  statusLabel: string;
} {
  if (order.order_status === 'CANCELLED') {
    return {
      currentStep: 0,
      isDone: false,
      isFailed: false,
      isCancelled: true,
      statusLabel: 'Đã hủy đơn',
    };
  }
  const sh = order.shipment;
  if (sh?.status === 'FAILED') {
    return {
      currentStep: 3,
      isDone: false,
      isFailed: true,
      isCancelled: false,
      statusLabel: 'Giao thất bại',
    };
  }
  if (order.order_status === 'COMPLETED' || sh?.status === 'DELIVERED') {
    return {
      currentStep: 4,
      isDone: true,
      isFailed: false,
      isCancelled: false,
      statusLabel:
        order.channel === 'POS_OFFLINE' ? 'Hoàn tất tại quầy POS' : 'Giao hàng hoàn tất',
    };
  }
  if (order.order_status === 'SHIPPING' || sh?.status === 'DELIVERING') {
    return {
      currentStep: 3,
      isDone: false,
      isFailed: false,
      isCancelled: false,
      statusLabel: 'Shipper đang giao hàng',
    };
  }
  if (sh?.status === 'PICKED_UP') {
    return {
      currentStep: 2,
      isDone: false,
      isFailed: false,
      isCancelled: false,
      statusLabel: 'Shipper đã lấy hàng',
    };
  }
  if (order.order_status === 'PACKING' || sh?.status === 'WAITING_PICKUP') {
    return {
      currentStep: 1.5,
      isDone: false,
      isFailed: false,
      isCancelled: false,
      statusLabel: 'Đã đóng gói — Chờ Shipper lấy',
    };
  }
  return {
    currentStep: 1,
    isDone: false,
    isFailed: false,
    isCancelled: false,
    statusLabel: 'Chờ kho đóng gói',
  };
}

function resolveRentalStep(rental: RentalRecord): {
  currentStep: number;
  isDone: boolean;
  isFailed: boolean;
  isCancelled: boolean;
  statusLabel: string;
} {
  if (rental.status === 'CANCELLED') {
    return {
      currentStep: 0,
      isDone: false,
      isFailed: false,
      isCancelled: true,
      statusLabel: 'Đã hủy phiếu thuê',
    };
  }
  const sh = rental.shipment;
  if (sh?.status === 'FAILED') {
    return {
      currentStep: 3,
      isDone: false,
      isFailed: true,
      isCancelled: false,
      statusLabel: 'Giao đồ thuê thất bại',
    };
  }
  if (
    rental.status === 'RETURNED' ||
    rental.status === 'ACTIVE' ||
    rental.status === 'OVERDUE' ||
    sh?.status === 'DELIVERED'
  ) {
    return {
      currentStep: 4,
      isDone: true,
      isFailed: false,
      isCancelled: false,
      statusLabel:
        rental.status === 'RETURNED'
          ? 'Đã trả đồ & hoàn tất hợp đồng'
          : rental.status === 'OVERDUE'
          ? 'Quá hạn trả đồ'
          : 'Khách đã nhận trang phục',
    };
  }
  if (sh?.status === 'DELIVERING') {
    return {
      currentStep: 3,
      isDone: false,
      isFailed: false,
      isCancelled: false,
      statusLabel: 'Shipper đang giao đồ thuê',
    };
  }
  if (sh?.status === 'PICKED_UP') {
    return {
      currentStep: 2,
      isDone: false,
      isFailed: false,
      isCancelled: false,
      statusLabel: 'Shipper đã lấy đồ thuê',
    };
  }
  if (sh?.status === 'WAITING_PICKUP' || rental.status === 'SHIPPING') {
    return {
      currentStep: 1.5,
      isDone: false,
      isFailed: false,
      isCancelled: false,
      statusLabel: 'Đã soạn đồ — Chờ Shipper lấy',
    };
  }
  return {
    currentStep: 1,
    isDone: false,
    isFailed: false,
    isCancelled: false,
    statusLabel: 'Đã giữ chỗ — Nhận tại cửa hàng',
  };
}

function DeliveryTimeline({
  currentStep,
  isFailed,
  isCancelled,
}: {
  currentStep: number;
  isFailed: boolean;
  isCancelled: boolean;
}) {
  if (isCancelled) {
    return (
      <div className="mt-3 flex items-center gap-2 rounded-xl bg-stone-100 px-3 py-2 text-xs font-medium text-stone-600">
        <XCircle className="h-4 w-4 text-stone-500" />
        Giao dịch đã được hủy, tồn kho đã tự động hoàn trả.
      </div>
    );
  }

  return (
    <div className="mt-4">
      <div className="grid grid-cols-4 gap-2">
        {STEPS.map((label, idx) => {
          const stepNum = idx + 1;
          const completed = currentStep >= stepNum;
          const active = Math.ceil(currentStep) === stepNum && !completed;
          const isErrorStep = isFailed && stepNum === 3;

          return (
            <div key={label} className="relative flex flex-col items-center text-center">
              {idx < STEPS.length - 1 && (
                <div
                  className={`absolute left-1/2 top-3.5 hidden h-0.5 w-full sm:block ${
                    currentStep > stepNum ? 'bg-lac-crimson' : 'bg-stone-200'
                  }`}
                />
              )}
              <div
                className={`relative z-10 flex h-7 w-7 items-center justify-center rounded-full border text-xs font-bold transition ${
                  isErrorStep
                    ? 'border-red-500 bg-red-100 text-red-700'
                    : completed
                    ? 'border-lac-crimson bg-lac-crimson text-white shadow-sm'
                    : active
                    ? 'border-lac-gold bg-amber-50 text-lac-crimson ring-2 ring-lac-gold/30'
                    : 'border-stone-300 bg-white text-stone-400'
                }`}
              >
                {completed ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : isErrorStep ? (
                  <AlertTriangle className="h-3.5 w-3.5" />
                ) : (
                  stepNum
                )}
              </div>
              <span
                className={`mt-1.5 text-[11px] leading-tight ${
                  isErrorStep
                    ? 'font-bold text-red-700'
                    : completed || active
                    ? 'font-semibold text-lac-crimson'
                    : 'text-stone-400'
                }`}
              >
                {label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ShipmentBadge({ shipment }: { shipment?: ShipmentRecord | null }) {
  if (!shipment) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-lac-cream/70 px-3 py-2 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <Truck className="h-4 w-4 text-lac-crimson" />
        <span>
          Mã vận đơn: <strong className="font-mono">{shipment.tracking_code}</strong>
        </span>
        {shipment.shipper_name && (
          <span className="text-stone-600">
            • Shipper: <strong>{shipment.shipper_name}</strong>
          </span>
        )}
        {shipment.shipper_phone && (
          <span className="inline-flex items-center gap-1 text-stone-600">
            <Phone className="h-3 w-3" />
            {shipment.shipper_phone}
          </span>
        )}
      </div>
      <div className="flex items-center gap-2">
        {Number(shipment.cod_amount) > 0 && (
          <span
            className={`rounded-full px-2 py-0.5 font-semibold ${
              shipment.is_cod_collected
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-amber-100 text-amber-900'
            }`}
          >
            COD: {formatVnd(shipment.cod_amount)}{' '}
            {shipment.is_cod_collected ? '(Đã thu)' : '(Chờ thu)'}
          </span>
        )}
      </div>
    </div>
  );
}

const DEPOSIT_STATUS_VI: Record<RentalRecord['deposit_status'], { text: string; cls: string }> = {
  HELD: { text: 'Đang giữ tiền cọc', cls: 'bg-amber-100 text-amber-900' },
  REFUNDED: { text: 'Đã hoàn / Miễn cọc', cls: 'bg-emerald-100 text-emerald-800' },
  DEDUCTED: { text: 'Đã khấu trừ phí phạt', cls: 'bg-red-100 text-red-800' },
};

export default function OrderTrackingList({
  orders,
  rentals,
  onCancelRental,
  showOrders = true,
  showRentals = true,
  emptyText = 'Chưa có đơn mua hoặc phiếu thuê nào.',
}: OrderTrackingListProps) {
  const visibleOrders = showOrders ? orders : [];
  const visibleRentals = showRentals ? rentals : [];

  if (visibleOrders.length === 0 && visibleRentals.length === 0) {
    return (
      <div className="card-lac p-10 text-center text-sm text-stone-500">
        <Package className="mx-auto mb-2 h-9 w-9 text-stone-300" />
        {emptyText}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Orders */}
      {visibleOrders.map((order) => {
        const stepInfo = resolveOrderStep(order);
        return (
          <div key={`ord-${order.id}`} className="card-lac p-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-100 pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-lac-sand px-2.5 py-0.5 text-[11px] font-bold text-lac-crimson">
                    <ShoppingBag className="h-3 w-3" />
                    ĐƠN MUA
                  </span>
                  <span className="font-mono text-base font-bold text-lac-crimson">
                    {order.order_code}
                  </span>
                  <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-medium text-stone-700">
                    {order.channel === 'POS_OFFLINE' ? 'Mua tại cửa hàng' : 'Đặt trực tuyến'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-stone-500">
                  Ngày tạo: {formatDateTime(order.created_at)} • Thanh toán:{' '}
                  <strong>
                    {PAYMENT_METHOD_LABEL[order.payment_method] || order.payment_method}
                  </strong>{' '}
                  ({order.payment_status === 'PAID' ? 'Đã thanh toán' : 'Chưa thanh toán'})
                </p>
                {order.shipping_address && (
                  <p className="mt-0.5 text-xs text-stone-600">
                    Địa chỉ / Nhận hàng: {order.shipping_address}
                  </p>
                )}
              </div>

              <div className="text-right">
                <div className="font-serif text-lg font-bold text-lac-crimson">
                  {formatVnd(order.total_amount)}
                </div>
                <div className="mt-0.5 inline-block rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-lac-crimson">
                  {stepInfo.statusLabel}
                </div>
              </div>
            </div>

            {Array.isArray(order.items) && order.items.length > 0 && (
              <div className="mt-3 space-y-1 text-xs text-stone-700">
                {order.items.map((it) => (
                  <div key={it.id} className="flex justify-between">
                    <span>
                      {it.product_name} ({it.color}, Size {it.size}) × {it.quantity}
                    </span>
                    <span className="font-semibold">
                      {formatVnd(it.unit_price * it.quantity)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <ShipmentBadge shipment={order.shipment} />

            <DeliveryTimeline
              currentStep={stepInfo.currentStep}
              isFailed={stepInfo.isFailed}
              isCancelled={stepInfo.isCancelled}
            />
          </div>
        );
      })}

      {/* Rentals */}
      {visibleRentals.map((rental) => {
        const stepInfo = resolveRentalStep(rental);
        const depositBadge = DEPOSIT_STATUS_VI[rental.deposit_status] || DEPOSIT_STATUS_VI.HELD;
        const isOverdue = rental.status === 'OVERDUE';

        return (
          <div
            key={`rnt-${rental.id}`}
            className={`card-lac p-5 ${isOverdue ? 'border-red-300 bg-red-50/20' : ''}`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-100 pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                    <CalendarClock className="h-3 w-3" />
                    PHIẾU THUÊ
                  </span>
                  <span className="font-mono text-base font-bold text-amber-900">
                    {rental.rental_code}
                  </span>
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${depositBadge.cls}`}>
                    {depositBadge.text}
                  </span>
                </div>

                <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-600">
                  <span>
                    Ngày nhận: <strong>{formatDateOnly(rental.start_date)}</strong>
                  </span>
                  <span className={isOverdue ? 'font-bold text-red-700' : ''}>
                    Ngày phải trả: <strong>{formatDateOnly(rental.end_date)}</strong>
                    {isOverdue && ' (QUÁ HẠN)'}
                  </span>
                  {rental.actual_return_date && (
                    <span className="text-emerald-700">
                      Đã trả ngày: <strong>{formatDateOnly(rental.actual_return_date)}</strong>
                    </span>
                  )}
                </div>

                {rental.shipping_address && (
                  <p className="mt-0.5 text-xs text-stone-500">
                    Hình thức / Địa chỉ: {rental.shipping_address}
                  </p>
                )}
              </div>

              <div className="text-right">
                <div className="font-serif text-lg font-bold text-amber-900">
                  Phí thuê: {formatVnd(rental.total_rental_fee)}
                </div>
                <div className="text-xs text-stone-600">
                  Tiền cọc:{' '}
                  <strong>
                    {Number(rental.total_deposit) === 0
                      ? '0đ (Miễn cọc)'
                      : formatVnd(rental.total_deposit)}
                  </strong>
                </div>
                {Number(rental.penalty_fee) > 0 && (
                  <div className="text-xs font-bold text-red-700">
                    Phí phạt trễ hạn: {formatVnd(rental.penalty_fee)}
                  </div>
                )}
                {rental.status === 'BOOKED' && onCancelRental && (
                  <button
                    type="button"
                    onClick={() => onCancelRental(rental.id)}
                    className="mt-1.5 rounded-lg border border-red-200 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                  >
                    Hủy đặt thuê
                  </button>
                )}
              </div>
            </div>

            {Array.isArray(rental.items) && rental.items.length > 0 && (
              <div className="mt-3 space-y-1 text-xs text-stone-700">
                {rental.items.map((it) => (
                  <div key={it.id} className="flex justify-between">
                    <span>
                      {it.product_name} ({it.color}, Size {it.size}) × {it.quantity}
                    </span>
                    <span className="font-semibold">
                      {formatVnd(it.daily_price)}/ngày • Cọc {formatVnd(it.deposit_price)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <ShipmentBadge shipment={rental.shipment} />

            {rental.shipment || rental.status === 'SHIPPING' ? (
              <DeliveryTimeline
                currentStep={stepInfo.currentStep}
                isFailed={stepInfo.isFailed}
                isCancelled={stepInfo.isCancelled}
              />
            ) : (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-lac-sand/60 px-3.5 py-2.5 text-xs">
                <span className="flex items-center gap-1.5 font-medium text-lac-crimson">
                  <ShieldCheck className="h-4 w-4 text-lac-gold" />
                  Trạng thái hiện tại: <strong>{stepInfo.statusLabel}</strong>
                </span>
                <span className="text-stone-500">
                  Khách: {rental.customer_name} ({rental.customer_phone})
                </span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
