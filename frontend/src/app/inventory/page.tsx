'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  ArrowDownUp,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  Package,
  Plus,
  PlusCircle,
  Search,
  Shirt,
  WashingMachine,
  X,
} from 'lucide-react';
import RoleGate from '@/components/RoleGate';
import { useApp } from '@/context/AppContext';
import { apiFetch } from '@/lib/api';
import {
  formatDateTime,
  formatVnd,
  INVENTORY_TX_LABEL,
  LISTING_TYPE_LABEL,
} from '@/lib/format';
import {
  Category,
  InventoryTxRecord,
  ListingType,
  Product,
  ProductVariant,
  VariantSize,
} from '@/types';

interface VariantWithProduct extends ProductVariant {
  product_name: string;
  category_name: string;
  listing_type: ListingType;
}

export default function InventoryManagerPage() {
  const { user } = useApp();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<InventoryTxRecord[]>([]);

  const [activeTab, setActiveTab] = useState<'variants' | 'products' | 'ledger'>(
    'variants'
  );
  const [search, setSearch] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  // Stock-In Modal
  const [stockInTarget, setStockInTarget] = useState<VariantWithProduct | null>(null);
  const [stockInQty, setStockInQty] = useState(5);
  const [stockInNote, setStockInNote] = useState('Nhập thêm hàng từ xưởng Lạc Việt');

  // Audit Adjustment Modal
  const [adjustTarget, setAdjustTarget] = useState<VariantWithProduct | null>(null);
  const [adjustNewQty, setAdjustNewQty] = useState(0);
  const [adjustReason, setAdjustReason] = useState('');

  // Product Create / Edit Modal
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [pCategoryId, setPCategoryId] = useState<number>(1);
  const [pSkuPrefix, setPSkuPrefix] = useState('');
  const [pName, setPName] = useState('');
  const [pListingType, setPListingType] = useState<ListingType>('BOTH');
  const [pBasePrice, setPBasePrice] = useState(950000);
  const [pRentalPrice, setPRentalPrice] = useState(150000);
  const [pDeposit, setPDeposit] = useState(500000);
  const [pMaterial, setPMaterial] = useState('Lụa tơ tằm Vạn Phúc');
  const [pStory, setPStory] = useState('');
  const [pActive, setPActive] = useState(true);
  // New variant initial spec (when adding a new product)
  const [pInitColor, setPInitColor] = useState('Đỏ son');
  const [pInitSize, setPInitSize] = useState<VariantSize>('M');
  const [pInitQty, setPInitQty] = useState(5);
  const [pInitMinAlert, setPInitMinAlert] = useState(3);

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const loadData = useCallback(async () => {
    try {
      const [prodRes, catRes, txRes] = await Promise.all([
        apiFetch<{ products: Product[] }>('/api/products?includeInactive=true'),
        apiFetch<{ categories: Category[] }>('/api/catalog/categories'),
        apiFetch<{ transactions: InventoryTxRecord[] }>('/api/inventory/transactions'),
      ]);
      setProducts(prodRes.products || []);
      setCategories(catRes.categories || []);
      if (catRes.categories?.[0]) {
        setPCategoryId((prev) => prev || catRes.categories[0].id);
      }
      setTransactions(txRes.transactions || []);
    } catch (err) {
      console.error(err);
    }
  }, []);

  useEffect(() => {
    if (
      user &&
      ['INVENTORY_MANAGER', 'SHOP_MANAGER', 'ADMIN'].includes(user.role)
    ) {
      loadData();
    }
  }, [user, loadData]);

  const allVariants: VariantWithProduct[] = useMemo(
    () =>
      products.flatMap((p) =>
        p.variants.map((v) => ({
          ...v,
          product_name: p.name,
          category_name: p.category_name,
          listing_type: p.listing_type,
        }))
      ),
    [products]
  );

  const lowStockVariants = useMemo(
    () => allVariants.filter((v) => v.available_qty <= v.min_stock_alert),
    [allVariants]
  );

  const filteredVariants = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allVariants.filter((v) => {
      if (lowStockOnly && v.available_qty > v.min_stock_alert) return false;
      if (!q) return true;
      return (
        v.sku.toLowerCase().includes(q) ||
        v.product_name.toLowerCase().includes(q) ||
        v.color.toLowerCase().includes(q)
      );
    });
  }, [allVariants, search, lowStockOnly]);

  const stats = useMemo(() => {
    let available = 0;
    let rented = 0;
    let laundry = 0;
    for (const v of allVariants) {
      available += Number(v.available_qty || 0);
      rented += Number(v.rented_qty || 0);
      laundry += Number(v.laundry_qty || 0);
    }
    return { available, rented, laundry };
  }, [allVariants]);

  const submitStockIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockInTarget) return;
    setFeedback(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/inventory/stock-in', {
        method: 'POST',
        body: JSON.stringify({
          variant_id: stockInTarget.id,
          quantity: Math.max(1, Number(stockInQty || 1)),
          note: stockInNote.trim() || 'Nhập kho mới',
        }),
      });
      setStockInTarget(null);
      setFeedback({ type: 'ok', text: res.message });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  };

  const submitAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    if (!adjustReason.trim()) {
      setFeedback({
        type: 'err',
        text: 'Bắt buộc phải nhập lý do kiểm kê để lưu nhật ký kiểm toán (audit_logs).',
      });
      return;
    }
    setFeedback(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/inventory/adjust', {
        method: 'POST',
        body: JSON.stringify({
          variant_id: adjustTarget.id,
          new_qty: Math.max(0, Number(adjustNewQty)),
          reason: adjustReason.trim(),
        }),
      });
      setAdjustTarget(null);
      setAdjustReason('');
      setFeedback({ type: 'ok', text: res.message });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  };

  const openCreateProduct = () => {
    setEditingProduct(null);
    setPCategoryId(categories[0]?.id || 1);
    setPSkuPrefix('');
    setPName('');
    setPListingType('BOTH');
    setPBasePrice(950000);
    setPRentalPrice(150000);
    setPDeposit(500000);
    setPMaterial('Lụa tơ tằm Vạn Phúc');
    setPStory('');
    setPActive(true);
    setPInitColor('Đỏ son');
    setPInitSize('M');
    setPInitQty(5);
    setPInitMinAlert(3);
    setProductModalOpen(true);
  };

  const openEditProduct = (p: Product) => {
    setEditingProduct(p);
    setPCategoryId(p.category_id);
    setPSkuPrefix(p.sku_prefix);
    setPName(p.name);
    setPListingType(p.listing_type);
    setPBasePrice(Number(p.base_price));
    setPRentalPrice(Number(p.rental_price_per_day));
    setPDeposit(Number(p.deposit_amount));
    setPMaterial(p.material || '');
    setPStory(p.cultural_story || '');
    setPActive(Boolean(p.is_active));
    setProductModalOpen(true);
  };

  const submitProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      if (editingProduct) {
        const res = await apiFetch<{ message: string }>(
          `/api/products/${editingProduct.id}`,
          {
            method: 'PUT',
            body: JSON.stringify({
              category_id: pCategoryId,
              name: pName.trim(),
              listing_type: pListingType,
              base_price: Number(pBasePrice),
              rental_price_per_day: Number(pRentalPrice),
              deposit_amount: Number(pDeposit),
              material: pMaterial.trim() || null,
              cultural_story: pStory.trim() || null,
              is_active: pActive,
            }),
          }
        );
        setFeedback({ type: 'ok', text: res.message });
      } else {
        const cleanPrefix = pSkuPrefix.trim().toUpperCase();
        const sku = `${cleanPrefix}-${pInitSize}`;
        const res = await apiFetch<{ message: string }>('/api/products', {
          method: 'POST',
          body: JSON.stringify({
            category_id: pCategoryId,
            sku_prefix: cleanPrefix,
            name: pName.trim(),
            listing_type: pListingType,
            base_price: Number(pBasePrice),
            rental_price_per_day: Number(pRentalPrice),
            deposit_amount: Number(pDeposit),
            material: pMaterial.trim() || null,
            cultural_story: pStory.trim() || null,
            variants: [
              {
                sku,
                color: pInitColor.trim() || 'Mộc',
                size: pInitSize,
                available_qty: Number(pInitQty),
                min_stock_alert: Number(pInitMinAlert),
                qr_token: `QR-${sku}`,
              },
            ],
          }),
        });
        setFeedback({ type: 'ok', text: res.message });
      }
      setProductModalOpen(false);
      await loadData();
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  };

  return (
    <RoleGate
      allowedRoles={['INVENTORY_MANAGER', 'SHOP_MANAGER', 'ADMIN']}
      pageTitle="Quản Lý Kho Toàn Diện Lạc Việt"
      pageSubtitle="Vui lòng đăng nhập bằng tài khoản Quản lý kho hoặc Quản lý cửa hàng."
    >
      <div className="space-y-6">
        {/* Header & Primary Action */}
        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-serif text-2xl font-bold text-lac-crimson sm:text-3xl">
                Quản Lý Tồn Kho Toàn Diện &amp; Danh Mục Sản Phẩm
              </h1>
              <p className="mt-1 text-xs text-stone-500">
                Theo dõi tách bạch hàng Sẵn sàng — Đang thuê — Đang giặt là, kiểm kê định kỳ và cập nhật bảng giá sản phẩm.
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateProduct}
              className="btn-primary text-xs"
            >
              <Plus className="h-4 w-4" />
              Thêm Sản Phẩm &amp; Biến Thể Mới
            </button>
          </div>

          {/* 4 KPI Strip */}
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-stone-200 bg-emerald-50/50 p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-stone-600">
                <span>Sẵn sàng trên kệ</span>
                <Package className="h-4 w-4 text-emerald-700" />
              </div>
              <div className="mt-1 font-serif text-2xl font-bold text-emerald-800">
                {stats.available}
              </div>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-amber-50/50 p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-stone-600">
                <span>Đang cho thuê</span>
                <Shirt className="h-4 w-4 text-amber-700" />
              </div>
              <div className="mt-1 font-serif text-2xl font-bold text-amber-800">
                {stats.rented}
              </div>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-sky-50/50 p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-stone-600">
                <span>Đang giặt là</span>
                <WashingMachine className="h-4 w-4 text-sky-700" />
              </div>
              <div className="mt-1 font-serif text-2xl font-bold text-sky-800">
                {stats.laundry}
              </div>
            </div>
            <div className="rounded-2xl border border-red-200 bg-red-50/70 p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-red-800">
                <span>Dưới định mức an toàn</span>
                <AlertOctagon className="h-4 w-4 text-red-600" />
              </div>
              <div className="mt-1 font-serif text-2xl font-bold text-red-700">
                {lowStockVariants.length} SKU
              </div>
            </div>
          </div>

          {/* Sub-tabs */}
          <div className="mt-5 flex flex-wrap gap-2 border-t border-stone-100 pt-4">
            <button
              type="button"
              onClick={() => setActiveTab('variants')}
              className={`rounded-2xl px-4 py-2 text-xs font-bold transition ${
                activeTab === 'variants'
                  ? 'bg-lac-crimson text-white'
                  : 'border border-stone-200 bg-white text-lac-ink hover:bg-lac-sand/60'
              }`}
            >
              1. Bảng Tồn Kho SKU ({allVariants.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('products')}
              className={`rounded-2xl px-4 py-2 text-xs font-bold transition ${
                activeTab === 'products'
                  ? 'bg-lac-crimson text-white'
                  : 'border border-stone-200 bg-white text-lac-ink hover:bg-lac-sand/60'
              }`}
            >
              2. Sản Phẩm &amp; Bảng Giá ({products.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ledger')}
              className={`rounded-2xl px-4 py-2 text-xs font-bold transition ${
                activeTab === 'ledger'
                  ? 'bg-lac-crimson text-white'
                  : 'border border-stone-200 bg-white text-lac-ink hover:bg-lac-sand/60'
              }`}
            >
              3. Sổ Cái Kiểm Kê &amp; Xuất Nhập ({transactions.length})
            </button>
          </div>
        </div>

        {/* Red Low-Stock Alert Banner */}
        {lowStockVariants.length > 0 && (
          <div className="rounded-3xl border-2 border-red-300 bg-red-50/80 p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-red-900">
                <AlertOctagon className="h-5 w-5 text-red-600" />
                Cảnh báo đỏ: {lowStockVariants.length} biến thể SKU chạm hoặc dưới định mức an toàn
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('variants');
                  setLowStockOnly((v) => !v);
                }}
                className="rounded-xl border border-red-300 bg-white px-3 py-1 text-xs font-bold text-red-800 hover:bg-red-100"
              >
                {lowStockOnly ? 'Hiện tất cả SKU' : 'Chỉ lọc SKU cảnh báo'}
              </button>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {lowStockVariants.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => {
                    setStockInTarget(v);
                    setStockInQty(5);
                  }}
                  className="rounded-xl border border-red-300 bg-white px-3 py-1.5 text-left text-xs shadow-sm transition hover:bg-red-100"
                >
                  <span className="font-mono font-bold text-red-800">{v.sku}</span>{' '}
                  <span className="text-stone-700">({v.product_name})</span>: còn{' '}
                  <strong className="text-red-700">{v.available_qty}</strong> / đm{' '}
                  {v.min_stock_alert}
                </button>
              ))}
            </div>
          </div>
        )}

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

        {/* TAB 1: Variants Stock Table */}
        {activeTab === 'variants' && (
          <div className="card-lac space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[240px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm nhanh theo mã SKU, tên sản phẩm hoặc màu sắc..."
                  className="input-lac pl-9 text-xs"
                />
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-stone-200 bg-lac-cream px-3 py-2 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={lowStockOnly}
                  onChange={(e) => setLowStockOnly(e.target.checked)}
                  className="accent-lac-crimson"
                />
                Chỉ hiện SKU dưới định mức ({lowStockVariants.length})
              </label>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-stone-200 bg-lac-cream/70 text-stone-600">
                  <tr>
                    <th className="p-3">SKU / Sản phẩm</th>
                    <th className="p-3">Phân loại / Màu / Size</th>
                    <th className="p-3 text-center">Sẵn sàng</th>
                    <th className="p-3 text-center">Đang cho thuê</th>
                    <th className="p-3 text-center">Đang giặt là</th>
                    <th className="p-3 text-center">Định mức cảnh báo</th>
                    <th className="p-3 text-right">Nghiệp vụ kho</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {filteredVariants.map((v) => {
                    const isLow = v.available_qty <= v.min_stock_alert;
                    return (
                      <tr
                        key={v.id}
                        className={isLow ? 'bg-red-50/40 hover:bg-red-50/70' : 'hover:bg-lac-cream/30'}
                      >
                        <td className="p-3">
                          <div className="font-mono font-bold text-lac-crimson">
                            {v.sku}
                          </div>
                          <div className="font-semibold text-lac-ink">{v.product_name}</div>
                        </td>
                        <td className="p-3">
                          <div>
                            {v.color} • Size <strong>{v.size}</strong>
                          </div>
                          <div className="text-[11px] text-stone-500">
                            {v.category_name}
                          </div>
                        </td>
                        <td className="p-3 text-center">
                          <span
                            className={`inline-block rounded-full px-3 py-1 font-extrabold ${
                              isLow
                                ? 'border border-red-300 bg-red-100 text-red-800'
                                : 'bg-emerald-100 text-emerald-900'
                            }`}
                          >
                            {v.available_qty}
                          </span>
                        </td>
                        <td className="p-3 text-center">
                          <span className="inline-block rounded-full bg-amber-100 px-3 py-1 font-bold text-amber-900">
                            {v.rented_qty}
                          </span>
                        </td>
                        <td className="p-3 text-center">
                          <span className="inline-block rounded-full bg-sky-100 px-3 py-1 font-bold text-sky-900">
                            {v.laundry_qty}
                          </span>
                        </td>
                        <td className="p-3 text-center font-mono text-stone-600">
                          &le; {v.min_stock_alert}
                        </td>
                        <td className="p-3">
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setStockInTarget(v);
                                setStockInQty(5);
                              }}
                              className="inline-flex items-center gap-1 rounded-xl bg-lac-crimson px-3 py-1.5 text-[11px] font-bold text-white hover:bg-lac-terracotta"
                            >
                              <PlusCircle className="h-3.5 w-3.5" />
                              Nhập kho mới
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setAdjustTarget(v);
                                setAdjustNewQty(v.available_qty);
                                setAdjustReason('');
                              }}
                              className="inline-flex items-center gap-1 rounded-xl border border-amber-400 bg-amber-50 px-3 py-1.5 text-[11px] font-bold text-amber-950 hover:bg-amber-100"
                            >
                              <ClipboardCheck className="h-3.5 w-3.5" />
                              Điều chỉnh kiểm kê
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 2: Products & Pricing CRUD */}
        {activeTab === 'products' && (
          <div className="card-lac space-y-4 p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-lg font-bold text-lac-crimson">
                Danh Sách Sản Phẩm &amp; Bảng Giá
              </h2>
              <button
                type="button"
                onClick={openCreateProduct}
                className="btn-outline text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm mới
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-stone-200 bg-lac-cream/70 text-stone-600">
                  <tr>
                    <th className="p-3">SKU Prefix / Tên sản phẩm</th>
                    <th className="p-3">Mô hình</th>
                    <th className="p-3">Giá bán</th>
                    <th className="p-3">Giá thuê/ngày</th>
                    <th className="p-3">Tiền cọc</th>
                    <th className="p-3 text-center">Tổng kho (Sẵn/Thuê/Giặt)</th>
                    <th className="p-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {products.map((p) => (
                    <tr key={p.id} className="hover:bg-lac-cream/30">
                      <td className="p-3">
                        <div className="font-mono font-bold text-lac-crimson">
                          {p.sku_prefix}
                          {!p.is_active && (
                            <span className="ml-2 rounded bg-stone-200 px-1.5 py-0.5 text-[10px] text-stone-600">
                              Ẩn
                            </span>
                          )}
                        </div>
                        <div className="font-semibold text-lac-ink">{p.name}</div>
                        <div className="text-[11px] text-stone-500">
                          {p.category_name} {p.material ? `• ${p.material}` : ''}
                        </div>
                      </td>
                      <td className="p-3">
                        <span className="rounded-full bg-lac-sand px-2.5 py-0.5 text-[10px] font-bold text-lac-crimson">
                          {LISTING_TYPE_LABEL[p.listing_type]}
                        </span>
                      </td>
                      <td className="p-3 font-bold text-lac-ink">
                        {formatVnd(p.base_price)}
                      </td>
                      <td className="p-3 font-bold text-amber-800">
                        {formatVnd(p.rental_price_per_day)}
                      </td>
                      <td className="p-3 text-stone-700">{formatVnd(p.deposit_amount)}</td>
                      <td className="p-3 text-center">
                        <strong className="text-emerald-700">{p.total_available}</strong> /{' '}
                        <strong className="text-amber-700">{p.total_rented}</strong> /{' '}
                        <strong className="text-sky-700">{p.total_laundry}</strong>
                      </td>
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          onClick={() => openEditProduct(p)}
                          className="inline-flex items-center gap-1 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-[11px] font-bold text-lac-ink hover:border-lac-crimson hover:text-lac-crimson"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Sửa sản phẩm &amp; Giá
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: Inventory Ledger */}
        {activeTab === 'ledger' && (
          <div className="card-lac p-5">
            <h2 className="flex items-center gap-2 font-serif text-lg font-bold text-lac-crimson">
              <ArrowDownUp className="h-4 w-4" />
              Lịch Sử Xuất / Nhập &amp; Kiểm Kê Kho
            </h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-stone-200 bg-lac-cream/70 text-stone-600">
                  <tr>
                    <th className="p-2.5">Thời gian</th>
                    <th className="p-2.5">Loại</th>
                    <th className="p-2.5">SKU / Sản phẩm</th>
                    <th className="p-2.5">Biến động SL</th>
                    <th className="p-2.5">Người thực hiện</th>
                    <th className="p-2.5">Ghi chú / Lý do</th>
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

        {/* Modal: Stock-In */}
        {stockInTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
            <form
              onSubmit={submitStockIn}
              className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-stone-200 pb-3">
                <h3 className="font-serif text-xl font-bold text-lac-crimson">
                  Nhập Kho Mới ({stockInTarget.sku})
                </h3>
                <button
                  type="button"
                  onClick={() => setStockInTarget(null)}
                  className="p-1 text-stone-400 hover:text-lac-crimson"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="mt-4 space-y-3 text-xs">
                <div className="rounded-xl bg-lac-cream p-3">
                  <div className="font-bold text-lac-ink">{stockInTarget.product_name}</div>
                  <div className="text-stone-600">
                    Màu {stockInTarget.color} • Size {stockInTarget.size} • Sẵn hiện tại:{' '}
                    <strong>{stockInTarget.available_qty}</strong>
                  </div>
                </div>
                <div>
                  <label className="label-lac">Số lượng nhập thêm (+)</label>
                  <input
                    required
                    type="number"
                    min={1}
                    value={stockInQty}
                    onChange={(e) => setStockInQty(Number(e.target.value))}
                    className="input-lac font-bold"
                  />
                </div>
                <div>
                  <label className="label-lac">Ghi chú phiếu nhập</label>
                  <input
                    value={stockInNote}
                    onChange={(e) => setStockInNote(e.target.value)}
                    className="input-lac"
                  />
                </div>
              </div>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setStockInTarget(null)}
                  className="btn-outline text-xs"
                >
                  Hủy
                </button>
                <button type="submit" className="btn-primary text-xs">
                  Xác nhận Nhập kho
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Modal: Audit Inventory Adjustment */}
        {adjustTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
            <form
              onSubmit={submitAdjust}
              className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-stone-200 pb-3">
                <h3 className="font-serif text-xl font-bold text-lac-crimson">
                  Điều Chỉnh Kiểm Kê ({adjustTarget.sku})
                </h3>
                <button
                  type="button"
                  onClick={() => setAdjustTarget(null)}
                  className="p-1 text-stone-400 hover:text-lac-crimson"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="mt-4 space-y-3 text-xs">
                <div className="rounded-xl bg-amber-50 p-3 text-amber-950">
                  Số lượng trên sổ hiện tại: <strong>{adjustTarget.available_qty}</strong>. Mọi điều chỉnh chênh lệch sẽ ghi vào nhật ký kiểm toán hệ thống để Quản trị viên &amp; Kế toán đối chiếu.
                </div>
                <div>
                  <label className="label-lac">Số lượng thực tế sau kiểm đếm *</label>
                  <input
                    required
                    type="number"
                    min={0}
                    value={adjustNewQty}
                    onChange={(e) => setAdjustNewQty(Number(e.target.value))}
                    className="input-lac font-bold"
                  />
                </div>
                <div>
                  <label className="label-lac">Lý do điều chỉnh kiểm kê (Bắt buộc) *</label>
                  <textarea
                    required
                    rows={3}
                    value={adjustReason}
                    onChange={(e) => setAdjustReason(e.target.value)}
                    placeholder="VD: Kiểm kê định kỳ tháng 12, phát hiện 1 áo rách chỉ chuyển sửa chữa..."
                    className="input-lac"
                  />
                </div>
              </div>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAdjustTarget(null)}
                  className="btn-outline text-xs"
                >
                  Hủy
                </button>
                <button type="submit" className="btn-primary text-xs">
                  Lưu điều chỉnh kiểm kê
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Modal: Create / Edit Product & Price */}
        {productModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
            <form
              onSubmit={submitProduct}
              className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-stone-200 pb-3">
                <h3 className="font-serif text-xl font-bold text-lac-crimson">
                  {editingProduct
                    ? `Cập Nhật Sản Phẩm & Giá (${editingProduct.sku_prefix})`
                    : 'Thêm Sản Phẩm Mới Lên Hệ Thống'}
                </h3>
                <button
                  type="button"
                  onClick={() => setProductModalOpen(false)}
                  className="p-1 text-stone-400 hover:text-lac-crimson"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="mt-4 space-y-3 text-xs">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="label-lac">Danh mục *</label>
                    <select
                      value={pCategoryId}
                      onChange={(e) => setPCategoryId(Number(e.target.value))}
                      className="input-lac"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label-lac">Mã tiền tố SKU (VD: LV-NC09) *</label>
                    <input
                      required
                      disabled={Boolean(editingProduct)}
                      value={pSkuPrefix}
                      onChange={(e) => setPSkuPrefix(e.target.value.toUpperCase())}
                      placeholder="LV-AD09"
                      className="input-lac font-mono uppercase disabled:bg-stone-100"
                    />
                  </div>
                </div>

                <div>
                  <label className="label-lac">Tên trang phục / sản phẩm *</label>
                  <input
                    required
                    value={pName}
                    onChange={(e) => setPName(e.target.value)}
                    placeholder="Áo Giao Lĩnh Hoa Cúc Lụa Vạn Phúc"
                    className="input-lac"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="label-lac">Hình thức kinh doanh</label>
                    <select
                      value={pListingType}
                      onChange={(e) => setPListingType(e.target.value as ListingType)}
                      className="input-lac"
                    >
                      <option value="BOTH">Bán &amp; Cho thuê</option>
                      <option value="SALE_ONLY">Chỉ bán</option>
                      <option value="RENT_ONLY">Chỉ cho thuê</option>
                    </select>
                  </div>
                  <div>
                    <label className="label-lac">Chất liệu làng nghề</label>
                    <input
                      value={pMaterial}
                      onChange={(e) => setPMaterial(e.target.value)}
                      className="input-lac"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="label-lac">Giá bán (VNĐ)</label>
                    <input
                      type="number"
                      min={0}
                      value={pBasePrice}
                      onChange={(e) => setPBasePrice(Number(e.target.value))}
                      className="input-lac font-bold"
                    />
                  </div>
                  <div>
                    <label className="label-lac">Giá thuê/ngày (VNĐ)</label>
                    <input
                      type="number"
                      min={0}
                      value={pRentalPrice}
                      onChange={(e) => setPRentalPrice(Number(e.target.value))}
                      className="input-lac font-bold"
                    />
                  </div>
                  <div>
                    <label className="label-lac">Tiền cọc thuê (VNĐ)</label>
                    <input
                      type="number"
                      min={0}
                      value={pDeposit}
                      onChange={(e) => setPDeposit(Number(e.target.value))}
                      className="input-lac font-bold"
                    />
                  </div>
                </div>

                <div>
                  <label className="label-lac">Câu chuyện văn hóa &amp; chất liệu Việt</label>
                  <textarea
                    rows={3}
                    value={pStory}
                    onChange={(e) => setPStory(e.target.value)}
                    placeholder="Kể nguồn gốc hoa văn, kỹ thuật dệt thủ công..."
                    className="input-lac"
                  />
                </div>

                {editingProduct ? (
                  <label className="flex items-center gap-2 font-semibold">
                    <input
                      type="checkbox"
                      checked={pActive}
                      onChange={(e) => setPActive(e.target.checked)}
                      className="accent-lac-crimson"
                    />
                    Đang mở bán / cho thuê công khai
                  </label>
                ) : (
                  <div className="grid gap-3 rounded-2xl border border-stone-200 bg-lac-cream/70 p-3.5 sm:grid-cols-4">
                    <div>
                      <label className="label-lac">Màu biến thể đầu</label>
                      <input
                        value={pInitColor}
                        onChange={(e) => setPInitColor(e.target.value)}
                        className="input-lac"
                      />
                    </div>
                    <div>
                      <label className="label-lac">Size</label>
                      <select
                        value={pInitSize}
                        onChange={(e) => setPInitSize(e.target.value as VariantSize)}
                        className="input-lac"
                      >
                        {['S', 'M', 'L', 'XL'].map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="label-lac">Tồn ban đầu</label>
                      <input
                        type="number"
                        min={0}
                        value={pInitQty}
                        onChange={(e) => setPInitQty(Number(e.target.value))}
                        className="input-lac"
                      />
                    </div>
                    <div>
                      <label className="label-lac">Định mức cảnh báo</label>
                      <input
                        type="number"
                        min={1}
                        value={pInitMinAlert}
                        onChange={(e) => setPInitMinAlert(Number(e.target.value))}
                        className="input-lac"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setProductModalOpen(false)}
                  className="btn-outline text-xs"
                >
                  Hủy
                </button>
                <button type="submit" className="btn-primary text-xs">
                  {editingProduct ? 'Lưu cập nhật sản phẩm' : 'Tạo sản phẩm mới'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </RoleGate>
  );
}
