'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  CheckCircle2,
  ClipboardList,
  PackageCheck,
  PlusCircle,
  Search,
  Sparkles,
  Truck,
  WashingMachine,
} from 'lucide-react';
import RoleGate from '@/components/RoleGate';
import { useApp } from '@/context/AppContext';
import { apiFetch } from '@/lib/api';
import {
  formatDateOnly,
  formatDateTime,
  formatVnd,
  INVENTORY_TX_LABEL,
} from '@/lib/format';
import { InventoryTxRecord, OrderRecord, Product, RentalRecord } from '@/types';

export default function WarehousePage() {
  const { user } = useApp();
  const isInvManager =
    user?.role === 'INVENTORY_MANAGER' ||
    user?.role === 'SHOP_MANAGER' ||
    user?.role === 'ADMIN';

  const [products, setProducts] = useState<Product[]>([]);
  const [transactions, setTransactions] = useState<InventoryTxRecord[]>([]);
  const [packingOrders, setPackingOrders] = useState<OrderRecord[]>([]);
  const [rentals, setRentals] = useState<RentalRecord[]>([]);

  const [activeTab, setActiveTab] = useState<
    'packing' | 'laundry' | 'stockin' | 'ledger'
  >('packing');

  // Stock-in form state (Tab 3)
  const [selectedVariantId, setSelectedVariantId] = useState<number | ''>('');
  const [stockInQty, setStockInQty] = useState(5);
  const [stockInNote, setStockInNote] = useState('Nhập hàng mới từ xưởng làng nghề Việt');
  const [stockSearch, setStockSearch] = useState('');

  // Quick table inline inputs
  const [rowQtyInput, setRowQtyInput] = useState<Record<number, number>>({});
  const [laundryDoneQty, setLaundryDoneQty] = useState<Record<number, number>>({});
  const [adjustReason, setAdjustReason] = useState<Record<number, string>>({});

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const loadData = useCallback(async () => {
    try {
      const [prodRes, txRes, packRes, rntRes] = await Promise.all([
        apiFetch<{ products: Product[] }>('/api/products?includeInactive=true'),
        apiFetch<{ transactions: InventoryTxRecord[] }>('/api/inventory/transactions'),
        apiFetch<{ orders: OrderRecord[] }>('/api/warehouse/packing-queue'),
        apiFetch<{ rentals: RentalRecord[] }>('/api/rentals'),
      ]);
      setProducts(prodRes.products || []);
      setTransactions(txRes.transactions || []);
      setPackingOrders(packRes.orders || []);
      setRentals(rntRes.rentals || []);
    } catch (err) {
      console.error(err);
    }
  }, []);

  useEffect(() => {
    if (
      user &&
      ['WAREHOUSE_STAFF', 'INVENTORY_MANAGER', 'SHOP_MANAGER', 'ADMIN'].includes(
        user.role
      )
    ) {
      loadData();
    }
  }, [user, loadData]);

  const allVariants = useMemo(
    () =>
      products.flatMap((p) =>
        p.variants.map((v) => ({
          ...v,
          product_name: p.name,
          material: p.material,
        }))
      ),
    [products]
  );

  useEffect(() => {
    if (!selectedVariantId && allVariants.length > 0) {
      setSelectedVariantId(allVariants[0].id);
    }
  }, [allVariants, selectedVariantId]);

  const handlePackOrder = async (orderId: number) => {
    setFeedback(null);
    try {
      const res = await apiFetch<{ message: string; shipment?: { tracking_code?: string } }>(
        `/api/warehouse/pack/${orderId}`,
        { method: 'PATCH' }
      );
      setFeedback({ type: 'ok', text: res.message });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  };

  const handleDispatchRental = async (rentalId: number) => {
    setFeedback(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/shipments', {
        method: 'POST',
        body: JSON.stringify({
          reference_type: 'RENTAL_DELIVERY',
          reference_id: rentalId,
        }),
      });
      setFeedback({ type: 'ok', text: res.message });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  };

  const handleFinishLaundry = async (variantId: number, maxQty: number) => {
    setFeedback(null);
    const qty = Math.min(maxQty, Math.max(1, Number(laundryDoneQty[variantId] ?? maxQty)));
    try {
      const res = await apiFetch<{ message: string }>('/api/inventory/finish-laundry', {
        method: 'PATCH',
        body: JSON.stringify({ variant_id: variantId, quantity: qty }),
      });
      setFeedback({ type: 'ok', text: res.message });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  };

  const handleFormStockIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVariantId) return;
    setFeedback(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/inventory/stock-in', {
        method: 'POST',
        body: JSON.stringify({
          variant_id: Number(selectedVariantId),
          quantity: Math.max(1, Number(stockInQty || 1)),
          note: stockInNote.trim() || 'Nhập hàng mới lên kệ',
        }),
      });
      setFeedback({ type: 'ok', text: res.message });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  };

  const handleRowStockIn = async (variantId: number) => {
    setFeedback(null);
    const qty = Math.max(1, Number(rowQtyInput[variantId] || 1));
    try {
      const res = await apiFetch<{ message: string }>('/api/inventory/stock-in', {
        method: 'POST',
        body: JSON.stringify({
          variant_id: variantId,
          quantity: qty,
          note: `Nhập nhanh +${qty} vào kệ kho`,
        }),
      });
      setFeedback({ type: 'ok', text: res.message });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  };

  const handleAdjust = async (variantId: number, currentQty: number) => {
    setFeedback(null);
    const newQty = Math.max(0, Number(rowQtyInput[variantId] ?? currentQty));
    const reason = (adjustReason[variantId] || '').trim();
    if (!reason) {
      setFeedback({
        type: 'err',
        text: 'Vui lòng nhập lý do kiểm kê trước khi điều chỉnh tồn kho.',
      });
      return;
    }
    try {
      const res = await apiFetch<{ message: string }>('/api/inventory/adjust', {
        method: 'POST',
        body: JSON.stringify({
          variant_id: variantId,
          new_qty: newQty,
          reason,
        }),
      });
      setAdjustReason((prev) => ({ ...prev, [variantId]: '' }));
      setFeedback({ type: 'ok', text: res.message });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  };

  const lowStockVariants = allVariants.filter(
    (v) => v.available_qty <= v.min_stock_alert
  );
  const laundryVariants = allVariants.filter((v) => v.laundry_qty > 0);
  const onlineRentalsToDispatch = rentals.filter(
    (r) =>
      r.channel === 'ONLINE_WEB' &&
      r.status === 'BOOKED' &&
      !r.shipment
  );

  const filteredStockVariants = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    if (!q) return allVariants;
    return allVariants.filter(
      (v) =>
        v.sku.toLowerCase().includes(q) ||
        v.product_name.toLowerCase().includes(q) ||
        v.color.toLowerCase().includes(q)
    );
  }, [allVariants, stockSearch]);

  return (
    <RoleGate
      allowedRoles={['WAREHOUSE_STAFF', 'INVENTORY_MANAGER', 'SHOP_MANAGER', 'ADMIN']}
      pageTitle="Kho Vận, Đóng Gói & Xưởng Giặt Hấp Lạc Việt"
      pageSubtitle="Vui lòng đăng nhập bằng tài khoản Nhân viên kho hoặc Quản lý."
    >
      <div className="space-y-5">
        {/* Header */}
        <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-serif text-2xl font-bold text-lac-crimson">
                Trung Tâm Kho Vận, Đóng Gói &amp; Giặt Hấp
              </h1>
              <p className="text-xs text-stone-500">
                Nhặt hàng đóng gói gọi Shipper, xử lý đồ thuê hoàn trả đang giặt hấp và nhập hàng mới từ làng nghề.
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <div className="rounded-2xl bg-amber-50 px-3 py-2 font-bold text-amber-900">
                Chờ đóng gói: {packingOrders.length} đơn
              </div>
              <div className="rounded-2xl bg-sky-50 px-3 py-2 font-bold text-sky-900">
                Đang giặt hấp: {laundryVariants.reduce((s, v) => s + v.laundry_qty, 0)} bộ
              </div>
              <div className="rounded-2xl bg-red-50 px-3 py-2 font-bold text-red-800">
                Cảnh báo tồn thấp: {lowStockVariants.length} SKU
              </div>
            </div>
          </div>

          {/* Tabs */}
          <div className="mt-4 flex flex-wrap gap-2 border-t border-stone-100 pt-4">
            <button
              type="button"
              onClick={() => setActiveTab('packing')}
              className={`inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 text-xs font-bold transition ${
                activeTab === 'packing'
                  ? 'bg-lac-crimson text-white shadow-sm'
                  : 'border border-stone-200 bg-white text-lac-ink hover:bg-lac-sand/70'
              }`}
            >
              <PackageCheck className="h-4 w-4" />
              1. Đóng gói đơn Online ({packingOrders.length + onlineRentalsToDispatch.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('laundry')}
              className={`inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 text-xs font-bold transition ${
                activeTab === 'laundry'
                  ? 'bg-lac-crimson text-white shadow-sm'
                  : 'border border-stone-200 bg-white text-lac-ink hover:bg-lac-sand/70'
              }`}
            >
              <WashingMachine className="h-4 w-4" />
              2. Khu vực Giặt là &amp; Bảo trì ({laundryVariants.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('stockin')}
              className={`inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 text-xs font-bold transition ${
                activeTab === 'stockin'
                  ? 'bg-lac-crimson text-white shadow-sm'
                  : 'border border-stone-200 bg-white text-lac-ink hover:bg-lac-sand/70'
              }`}
            >
              <PlusCircle className="h-4 w-4" />
              3. Nhập hàng mới lên kệ ({allVariants.length} SKU)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ledger')}
              className={`inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 text-xs font-bold transition ${
                activeTab === 'ledger'
                  ? 'bg-lac-crimson text-white shadow-sm'
                  : 'border border-stone-200 bg-white text-lac-ink hover:bg-lac-sand/70'
              }`}
            >
              <ClipboardList className="h-4 w-4" />
              Sổ cái Xuất / Nhập ({transactions.length})
            </button>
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

        {/* TAB 1: Packing Queue */}
        {activeTab === 'packing' && (
          <div className="space-y-4">
            <h2 className="font-serif text-lg font-bold text-lac-crimson">
              Danh Sách Đơn Online Chờ Nhặt Hàng &amp; Đóng Gói
            </h2>

            {packingOrders.length === 0 ? (
              <div className="card-lac p-10 text-center text-sm text-stone-500">
                Hiện không có đơn hàng trực tuyến nào đang chờ đóng gói.
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {packingOrders.map((o) => (
                  <div
                    key={o.id}
                    className="card-lac flex flex-col justify-between space-y-4 p-5"
                  >
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-stone-100 pb-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-base font-bold text-lac-crimson">
                              {o.order_code}
                            </span>
                            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-900">
                              Chờ đóng gói
                            </span>
                          </div>
                          <div className="mt-1 text-xs font-semibold text-lac-ink">
                            Khách: {o.customer_name || 'Khách Web'}{' '}
                            {o.customer_phone ? `• ${o.customer_phone}` : ''}
                          </div>
                          <div className="mt-0.5 text-xs text-stone-500">
                            Địa chỉ: {o.shipping_address || 'Giao tận nơi'}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-serif text-base font-bold text-lac-crimson">
                            {formatVnd(o.total_amount)}
                          </div>
                          <div className="text-[11px] font-semibold text-stone-500">
                            {o.payment_method === 'COD'
                              ? 'Thu hộ COD'
                              : o.payment_method}
                          </div>
                        </div>
                      </div>

                      {/* Picking List */}
                      <div>
                        <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-stone-400">
                          Danh sách sản phẩm cần nhặt trên kệ:
                        </div>
                        <div className="space-y-1.5">
                          {o.items?.map((it) => (
                            <div
                              key={it.id}
                              className="flex items-center justify-between rounded-xl border border-stone-200 bg-lac-cream/70 px-3 py-2 text-xs"
                            >
                              <div>
                                <div className="font-bold text-lac-ink">
                                  {it.product_name}
                                </div>
                                <div className="font-mono text-[11px] text-lac-crimson">
                                  SKU: {it.sku} • Màu: {it.color} • Size: {it.size}
                                </div>
                              </div>
                              <span className="rounded-lg bg-lac-crimson px-2.5 py-1 font-bold text-white">
                                SL: {it.quantity}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handlePackOrder(o.id)}
                      className="btn-primary w-full py-3 text-xs"
                    >
                      <Truck className="h-4 w-4" />
                      Xác nhận đã đóng gói &amp; Gọi Shipper
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Optional Online Rentals pending manual dispatch */}
            {onlineRentalsToDispatch.length > 0 && (
              <div className="space-y-3 pt-4">
                <h3 className="font-serif text-base font-bold text-amber-900">
                  Phiếu Thuê Online Chờ Bàn Giao Vận Chuyển ({onlineRentalsToDispatch.length})
                </h3>
                <div className="grid gap-4 md:grid-cols-2">
                  {onlineRentalsToDispatch.map((r) => (
                    <div key={r.id} className="card-lac flex items-center justify-between gap-3 p-4">
                      <div className="text-xs">
                        <div className="font-mono font-bold text-amber-900">
                          {r.rental_code}
                        </div>
                        <div className="font-semibold text-lac-ink">
                          {r.customer_name} • {r.customer_phone}
                        </div>
                        <div className="text-stone-500">
                          Ngày nhận: {formatDateOnly(r.start_date)} • {r.shipping_address}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDispatchRental(r.id)}
                        className="btn-outline shrink-0 text-xs"
                      >
                        <Truck className="h-3.5 w-3.5" />
                        Tạo vận đơn
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: Laundry & Maintenance */}
        {activeTab === 'laundry' && (
          <div className="space-y-4">
            <div className="rounded-3xl border border-stone-200 bg-white p-4">
              <h2 className="font-serif text-lg font-bold text-lac-crimson">
                Khu Vực Giặt Hấp, Khử Khuẩn &amp; Bảo Trì Cổ Phục
              </h2>
              <p className="text-xs text-stone-500">
                Toàn bộ trang phục khách trả sau thuê được đưa về đây để hấp là cẩn thận trước khi đưa lại lên kệ bán và cho thuê.
              </p>
            </div>

            {laundryVariants.length === 0 ? (
              <div className="card-lac p-10 text-center text-sm text-stone-500">
                <Sparkles className="mx-auto mb-2 h-8 w-8 text-emerald-600" />
                Tuyệt vời! Toàn bộ đồ thuê trả lại đã được giặt hấp xong và đưa lên kệ.
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {laundryVariants.map((v) => (
                  <div
                    key={v.id}
                    className="card-lac flex flex-col justify-between space-y-4 border-sky-200 bg-sky-50/30 p-5"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-lac-crimson">
                          {v.sku}
                        </span>
                        <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-bold text-sky-900">
                          Đang giặt: {v.laundry_qty}
                        </span>
                      </div>
                      <h3 className="mt-1 font-serif text-base font-bold text-lac-ink">
                        {v.product_name}
                      </h3>
                      <p className="text-xs text-stone-600">
                        Màu: {v.color} • Size {v.size}{' '}
                        {v.material ? `• ${v.material}` : ''}
                      </p>
                      <div className="mt-2 text-xs text-stone-500">
                        Đang sẵn trên kệ: <strong>{v.available_qty}</strong> • Đang cho thuê:{' '}
                        <strong>{v.rented_qty}</strong>
                      </div>
                    </div>

                    <div className="space-y-2 border-t border-stone-200 pt-3">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-stone-600">
                          Số lượng hoàn tất:
                        </span>
                        <input
                          type="number"
                          min={1}
                          max={v.laundry_qty}
                          value={laundryDoneQty[v.id] ?? v.laundry_qty}
                          onChange={(e) =>
                            setLaundryDoneQty((prev) => ({
                              ...prev,
                              [v.id]: Number(e.target.value),
                            }))
                          }
                          className="w-16 rounded-xl border border-stone-300 bg-white px-2 py-1 text-center font-bold"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleFinishLaundry(v.id, v.laundry_qty)}
                        className="w-full rounded-xl bg-lac-jade py-2.5 text-xs font-bold text-white shadow hover:bg-emerald-800"
                      >
                        Đã giặt hấp xong - Đưa lên kệ
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: Stock-In Form + Inventory Table */}
        {activeTab === 'stockin' && (
          <div className="space-y-5">
            {lowStockVariants.length > 0 && (
              <div className="rounded-3xl border border-amber-300 bg-amber-50/80 p-4">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-950">
                  <AlertTriangle className="h-4 w-4 text-amber-700" />
                  Cảnh báo {lowStockVariants.length} biến thể đang ở dưới định mức an toàn
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {lowStockVariants.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setSelectedVariantId(v.id)}
                      className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] hover:border-lac-crimson"
                    >
                      <strong className="font-mono">{v.sku}</strong>: còn{' '}
                      <strong className="text-red-700">{v.available_qty}</strong>/{v.min_stock_alert}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Dedicated Stock-In Form */}
            <form
              onSubmit={handleFormStockIn}
              className="card-lac grid gap-4 p-5 md:grid-cols-12 md:items-end"
            >
              <div className="md:col-span-5">
                <label className="label-lac">
                  Chọn biến thể SKU nhập hàng từ xưởng / làng nghề
                </label>
                <select
                  required
                  value={selectedVariantId}
                  onChange={(e) => setSelectedVariantId(Number(e.target.value))}
                  className="input-lac text-xs"
                >
                  {allVariants.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.sku} — {v.product_name} ({v.color}, {v.size}) [Tồn: {v.available_qty}]
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="label-lac">Số lượng nhập (+)</label>
                <input
                  required
                  type="number"
                  min={1}
                  value={stockInQty}
                  onChange={(e) => setStockInQty(Number(e.target.value))}
                  className="input-lac text-xs font-bold"
                />
              </div>
              <div className="md:col-span-3">
                <label className="label-lac">Ghi chú phiếu nhập</label>
                <input
                  value={stockInNote}
                  onChange={(e) => setStockInNote(e.target.value)}
                  placeholder="Lô hàng làng lụa Vạn Phúc..."
                  className="input-lac text-xs"
                />
              </div>
              <div className="md:col-span-2">
                <button type="submit" className="btn-primary w-full py-2.5 text-xs">
                  <PlusCircle className="h-4 w-4" />
                  Nhập lên kệ
                </button>
              </div>
            </form>

            {/* Full Inventory Table with Quick Stock-In & Manager Adjust */}
            <div className="card-lac space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-serif text-base font-bold text-lac-crimson">
                  Bảng Tồn Kho Theo Biến Thể SKU
                </h3>
                <div className="relative w-full max-w-xs">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
                  <input
                    value={stockSearch}
                    onChange={(e) => setStockSearch(e.target.value)}
                    placeholder="Lọc theo SKU, tên hoặc màu..."
                    className="input-lac pl-8 text-xs"
                  />
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-stone-200 bg-lac-cream/60 text-stone-600">
                    <tr>
                      <th className="p-2.5">SKU / Sản phẩm</th>
                      <th className="p-2.5">Màu / Size</th>
                      <th className="p-2.5 text-center">Sẵn kệ</th>
                      <th className="p-2.5 text-center">Đang thuê</th>
                      <th className="p-2.5 text-center">Giặt là</th>
                      <th className="p-2.5">Thao tác nhanh</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {filteredStockVariants.map((v) => (
                      <tr key={v.id} className="hover:bg-lac-cream/30">
                        <td className="p-2.5">
                          <div className="font-mono font-bold text-lac-crimson">
                            {v.sku}
                          </div>
                          <div className="text-lac-ink">{v.product_name}</div>
                        </td>
                        <td className="p-2.5">
                          {v.color} / <strong>{v.size}</strong>
                        </td>
                        <td className="p-2.5 text-center">
                          <span
                            className={`rounded-full px-2 py-0.5 font-bold ${
                              v.available_qty <= v.min_stock_alert
                                ? 'bg-red-100 text-red-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {v.available_qty}
                          </span>
                        </td>
                        <td className="p-2.5 text-center font-semibold text-amber-800">
                          {v.rented_qty}
                        </td>
                        <td className="p-2.5 text-center font-semibold text-sky-800">
                          {v.laundry_qty}
                        </td>
                        <td className="p-2.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <input
                              type="number"
                              min={0}
                              placeholder={String(v.available_qty)}
                              value={rowQtyInput[v.id] ?? ''}
                              onChange={(e) =>
                                setRowQtyInput((prev) => ({
                                  ...prev,
                                  [v.id]: Number(e.target.value),
                                }))
                              }
                              className="w-16 rounded-lg border border-stone-300 px-2 py-1 text-center text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => handleRowStockIn(v.id)}
                              className="rounded-lg bg-lac-ink px-2.5 py-1 text-[11px] font-bold text-white hover:bg-lac-crimson"
                            >
                              + Nhập kho
                            </button>
                            {isInvManager && (
                              <>
                                <input
                                  placeholder="Lý do kiểm kê"
                                  value={adjustReason[v.id] ?? ''}
                                  onChange={(e) =>
                                    setAdjustReason((prev) => ({
                                      ...prev,
                                      [v.id]: e.target.value,
                                    }))
                                  }
                                  className="w-28 rounded-lg border border-stone-300 px-2 py-1 text-[11px]"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleAdjust(v.id, v.available_qty)}
                                  className="rounded-lg border border-amber-400 bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-900"
                                >
                                  Kiểm kê
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: Inventory Ledger */}
        {activeTab === 'ledger' && (
          <div className="card-lac overflow-hidden p-5">
            <h2 className="flex items-center gap-2 font-serif text-lg font-bold text-lac-crimson">
              <ArrowDownUp className="h-4 w-4" />
              Sổ Cái Biến Động Kho Hàng
            </h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-stone-200 bg-lac-cream/60 text-stone-600">
                  <tr>
                    <th className="p-2.5">Thời gian</th>
                    <th className="p-2.5">Loại giao dịch</th>
                    <th className="p-2.5">SKU / Sản phẩm</th>
                    <th className="p-2.5">SL</th>
                    <th className="p-2.5">Nhân sự</th>
                    <th className="p-2.5">Ghi chú</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {transactions.map((tx) => (
                    <tr key={tx.id}>
                      <td className="p-2.5 text-stone-500">
                        {formatDateTime(tx.created_at)}
                      </td>
                      <td className="p-2.5">
                        <span className="rounded-full bg-lac-sand px-2.5 py-0.5 text-[10px] font-bold text-lac-crimson">
                          {INVENTORY_TX_LABEL[tx.transaction_type] || tx.transaction_type}
                        </span>
                      </td>
                      <td className="p-2.5">
                        <strong className="font-mono">{tx.sku}</strong> — {tx.product_name}
                      </td>
                      <td className="p-2.5 font-bold">{tx.quantity}</td>
                      <td className="p-2.5">{tx.performed_by_name || 'Hệ thống'}</td>
                      <td className="p-2.5 text-stone-600">{tx.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </RoleGate>
  );
}
