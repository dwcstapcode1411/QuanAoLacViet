'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  ImagePlus,
  Layers,
  Palette,
  Plus,
  Ruler,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { compressImageFileToDataUrl } from '@/lib/imageUtils';
import { Category, ListingType, Product, VariantSize } from '@/types';

const ALL_SIZES: VariantSize[] = ['S', 'M', 'L', 'XL', 'Freesize'];

interface ColorEntry {
  id: string;
  color: string;
  image_url: string;
}

interface ProductFormModalProps {
  open: boolean;
  editingProduct: Product | null;
  categories: Category[];
  onClose: () => void;
  onSaved: (message: string) => void | Promise<void>;
}

function makeSkuSlug(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .replace(/[^a-zA-Z0-9]+/g, '')
    .toUpperCase()
    .slice(0, 6);
}

export default function ProductFormModal({
  open,
  editingProduct,
  categories,
  onClose,
  onSaved,
}: ProductFormModalProps) {
  const [categoryId, setCategoryId] = useState<number>(categories[0]?.id ?? 1);
  const [skuPrefix, setSkuPrefix] = useState('');
  const [name, setName] = useState('');
  const [listingType, setListingType] = useState<ListingType>('BOTH');
  const [basePrice, setBasePrice] = useState(850000);
  const [rentalPrice, setRentalPrice] = useState(180000);
  const [depositAmount, setDepositAmount] = useState(400000);
  const [material, setMaterial] = useState('Lụa tơ tằm');
  const [culturalStory, setCulturalStory] = useState('');
  const [coverImageUrl, setCoverImageUrl] = useState('/images/products/ao-dai-ngu-than.svg');
  const [isActive, setIsActive] = useState(true);

  const [colors, setColors] = useState<ColorEntry[]>([
    { id: 'c-1', color: 'Đỏ Son', image_url: '' },
  ]);
  const [selectedSizes, setSelectedSizes] = useState<VariantSize[]>(['S', 'M', 'L', 'XL']);
  const [defaultQty, setDefaultQty] = useState(6);
  const [minStockAlert, setMinStockAlert] = useState(3);
  const [qtyMap, setQtyMap] = useState<Record<string, number>>({});

  const [compressingKey, setCompressingKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);

    if (editingProduct) {
      setCategoryId(editingProduct.category_id);
      setSkuPrefix(editingProduct.sku_prefix);
      setName(editingProduct.name);
      setListingType(editingProduct.listing_type);
      setBasePrice(Number(editingProduct.base_price));
      setRentalPrice(Number(editingProduct.rental_price_per_day));
      setDepositAmount(Number(editingProduct.deposit_amount));
      setMaterial(editingProduct.material || '');
      setCulturalStory(editingProduct.cultural_story || '');
      setCoverImageUrl(editingProduct.image_url || '');
      setIsActive(Boolean(editingProduct.is_active));

      const colorMap = new Map<string, string>();
      const sizeSet = new Set<VariantSize>();
      const existingQtyMap: Record<string, number> = {};
      let firstMinAlert = 3;

      for (const v of editingProduct.variants || []) {
        const colorName = String(v.color || 'Mộc').trim();
        if (!colorMap.has(colorName)) {
          colorMap.set(colorName, v.image_url || '');
        } else if (!colorMap.get(colorName) && v.image_url) {
          colorMap.set(colorName, v.image_url);
        }
        if (ALL_SIZES.includes(v.size)) {
          sizeSet.add(v.size);
        }
        existingQtyMap[`${colorName}__${v.size}`] = Number(v.available_qty || 0);
        firstMinAlert = Number(v.min_stock_alert || 3);
      }

      const loadedColors: ColorEntry[] =
        colorMap.size > 0
          ? Array.from(colorMap.entries()).map(([color, image_url], idx) => ({
              id: `c-edit-${idx}`,
              color,
              image_url,
            }))
          : [{ id: 'c-edit-0', color: 'Mộc', image_url: '' }];

      setColors(loadedColors);
      setSelectedSizes(
        sizeSet.size > 0 ? ALL_SIZES.filter((s) => sizeSet.has(s)) : ['S', 'M', 'L', 'XL']
      );
      setQtyMap(existingQtyMap);
      setMinStockAlert(firstMinAlert);
    } else {
      setCategoryId(categories[0]?.id ?? 1);
      setSkuPrefix('');
      setName('');
      setListingType('BOTH');
      setBasePrice(850000);
      setRentalPrice(180000);
      setDepositAmount(400000);
      setMaterial('Lụa tơ tằm');
      setCulturalStory('');
      setCoverImageUrl('/images/products/ao-dai-ngu-than.svg');
      setIsActive(true);
      setColors([{ id: `c-new-${Date.now()}`, color: 'Đỏ Son', image_url: '' }]);
      setSelectedSizes(['S', 'M', 'L', 'XL']);
      setDefaultQty(6);
      setMinStockAlert(3);
      setQtyMap({});
    }
  }, [open, editingProduct, categories]);

  const validColors = useMemo(
    () => colors.filter((c) => c.color.trim().length > 0),
    [colors]
  );

  const combinations = useMemo(() => {
    const list: Array<{
      key: string;
      color: string;
      size: VariantSize;
      image_url: string;
      qty: number;
    }> = [];
    for (const c of validColors) {
      const colorName = c.color.trim();
      for (const size of selectedSizes) {
        const key = `${colorName}__${size}`;
        list.push({
          key,
          color: colorName,
          size,
          image_url: c.image_url.trim(),
          qty: qtyMap[key] !== undefined ? qtyMap[key] : defaultQty,
        });
      }
    }
    return list;
  }, [validColors, selectedSizes, qtyMap, defaultQty]);

  if (!open) return null;

  const handleUploadCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCompressingKey('cover');
    setError(null);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 800, 0.82);
      setCoverImageUrl(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể nén ảnh đại diện.');
    } finally {
      setCompressingKey(null);
    }
  };

  const handleUploadColorImage = async (
    entryId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCompressingKey(entryId);
    setError(null);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 800, 0.82);
      setColors((prev) =>
        prev.map((c) => (c.id === entryId ? { ...c, image_url: dataUrl } : c))
      );
      // Automatically use first uploaded color image as cover if cover is still placeholder SVG
      if (!coverImageUrl || coverImageUrl.endsWith('.svg')) {
        setCoverImageUrl(dataUrl);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể nén ảnh màu sắc.');
    } finally {
      setCompressingKey(null);
    }
  };

  const toggleSize = (size: VariantSize) => {
    setSelectedSizes((prev) =>
      prev.includes(size)
        ? prev.filter((s) => s !== size)
        : ALL_SIZES.filter((s) => s === size || prev.includes(s))
    );
  };

  const addColorRow = () => {
    setColors((prev) => [
      ...prev,
      { id: `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, color: '', image_url: '' },
    ]);
  };

  const removeColorRow = (id: string) => {
    if (colors.length <= 1) return;
    setColors((prev) => prev.filter((c) => c.id !== id));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (validColors.length === 0) {
      setError('Vui lòng nhập ít nhất 1 màu sắc cho sản phẩm.');
      return;
    }
    if (selectedSizes.length === 0) {
      setError('Vui lòng chọn ít nhất 1 kích cỡ (Size).');
      return;
    }

    const prefix = (skuPrefix || '').trim().toUpperCase();
    const colorImagesPayload: Record<string, string | null> = {};
    for (const c of validColors) {
      colorImagesPayload[c.color.trim()] = c.image_url.trim() || null;
    }

    const singleColor = validColors.length === 1;
    const variantsPayload = combinations.map((item) => {
      const existingMatch = editingProduct?.variants?.find(
        (ev) =>
          String(ev.color || '').trim().toLowerCase() === item.color.toLowerCase() &&
          ev.size === item.size
      );
      const colorSlug = makeSkuSlug(item.color);
      const generatedSku =
        existingMatch?.sku ||
        (singleColor || !colorSlug
          ? `${prefix}-${item.size}`
          : `${prefix}-${colorSlug}-${item.size}`);

      return {
        id: existingMatch?.id,
        sku: generatedSku,
        color: item.color,
        size: item.size,
        image_url: item.image_url || null,
        available_qty: Math.max(0, Math.floor(Number(item.qty || 0))),
        min_stock_alert: minStockAlert,
        qr_token: existingMatch?.qr_token || `QR-${generatedSku}`,
      };
    });

    const resolvedCover =
      coverImageUrl.trim() ||
      validColors.find((c) => c.image_url.trim())?.image_url.trim() ||
      '/images/products/ao-dai-ngu-than.svg';

    setSaving(true);
    try {
      if (editingProduct) {
        await apiFetch(`/api/products/${editingProduct.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            category_id: categoryId,
            name: name.trim(),
            listing_type: listingType,
            base_price: basePrice,
            rental_price_per_day: rentalPrice,
            deposit_amount: depositAmount,
            material: material.trim() || null,
            cultural_story: culturalStory.trim() || null,
            image_url: resolvedCover,
            is_active: isActive,
            color_images: colorImagesPayload,
            variants: variantsPayload,
            sync_variants: true,
          }),
        });
        await onSaved(`Đã cập nhật sản phẩm "${name.trim()}", ảnh theo màu và biến thể!`);
      } else {
        await apiFetch('/api/products', {
          method: 'POST',
          body: JSON.stringify({
            category_id: categoryId,
            sku_prefix: prefix,
            name: name.trim(),
            listing_type: listingType,
            base_price: basePrice,
            rental_price_per_day: rentalPrice,
            deposit_amount: depositAmount,
            material: material.trim() || null,
            cultural_story: culturalStory.trim() || null,
            image_url: resolvedCover,
            color_images: colorImagesPayload,
            variants: variantsPayload,
          }),
        });
        await onSaved(
          `Đã tạo sản phẩm "${name.trim()}" với ${variantsPayload.length} biến thể Màu × Size!`
        );
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu sản phẩm.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm sm:p-4">
      <form
        onSubmit={handleSubmit}
        className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl sm:p-7"
      >
        <div className="flex items-center justify-between border-b border-stone-200 pb-3.5">
          <div>
            <h3 className="font-serif text-xl font-bold text-lac-crimson">
              {editingProduct
                ? `Sửa Sản Phẩm & Ảnh (${editingProduct.sku_prefix})`
                : 'Thêm Sản Phẩm Mới (Tách Màu × Size & Tải Ảnh)'}
            </h3>
            <p className="mt-0.5 text-[11px] text-stone-500">
              Ảnh tải lên tự động nén (tối đa 800px, JPEG 0.82). Mỗi màu chỉ cần 1 ảnh dùng chung mọi size.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-lac-crimson"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        <div className="mt-4 space-y-5 text-xs">
          {/* Basic info */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label-lac">Danh mục *</label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(Number(e.target.value))}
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
              <label className="label-lac">Mã tiền tố SKU (VD: LV-AD09) *</label>
              <input
                required
                disabled={Boolean(editingProduct)}
                value={skuPrefix}
                onChange={(e) => setSkuPrefix(e.target.value.toUpperCase())}
                placeholder="LV-AD09"
                className="input-lac font-mono uppercase disabled:bg-stone-100"
              />
            </div>
          </div>

          <div>
            <label className="label-lac">Tên trang phục / sản phẩm *</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Áo Dài Ngũ Thân Tay Chẽn Gấm Hoa"
              className="input-lac"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="label-lac">Hình thức kinh doanh</label>
              <select
                value={listingType}
                onChange={(e) => setListingType(e.target.value as ListingType)}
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
                value={material}
                onChange={(e) => setMaterial(e.target.value)}
                className="input-lac"
              />
            </div>
            {editingProduct && (
              <div>
                <label className="label-lac">Trạng thái bán</label>
                <select
                  value={isActive ? 'ACTIVE' : 'INACTIVE'}
                  onChange={(e) => setIsActive(e.target.value === 'ACTIVE')}
                  className="input-lac"
                >
                  <option value="ACTIVE">Đang mở bán / thuê</option>
                  <option value="INACTIVE">Tạm ẩn khỏi cửa hàng</option>
                </select>
              </div>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="label-lac">Giá bán (VNĐ)</label>
              <input
                type="number"
                min={0}
                value={basePrice}
                onChange={(e) => setBasePrice(Number(e.target.value))}
                className="input-lac font-bold"
              />
            </div>
            <div>
              <label className="label-lac">Giá thuê / ngày (VNĐ)</label>
              <input
                type="number"
                min={0}
                value={rentalPrice}
                onChange={(e) => setRentalPrice(Number(e.target.value))}
                className="input-lac font-bold"
              />
            </div>
            <div>
              <label className="label-lac">Tiền cọc thuê (VNĐ)</label>
              <input
                type="number"
                min={0}
                value={depositAmount}
                onChange={(e) => setDepositAmount(Number(e.target.value))}
                className="input-lac font-bold"
              />
            </div>
          </div>

          {/* Main Product Image */}
          <div className="rounded-2xl border border-stone-200 bg-lac-cream/35 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-lac-ink">
                <ImagePlus className="h-4 w-4 text-lac-crimson" />
                Ảnh đại diện chính của sản phẩm
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-lac-crimson px-3 py-1.5 text-[11px] font-bold text-white shadow-sm hover:bg-lac-crimson-dark">
                <Upload className="h-3.5 w-3.5" />
                {compressingKey === 'cover'
                  ? 'Đang nén ảnh...'
                  : 'Chọn ảnh từ điện thoại / máy tính'}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleUploadCover}
                  className="hidden"
                />
              </label>
            </div>
            <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="h-24 w-20 shrink-0 overflow-hidden rounded-xl border border-stone-200 bg-white">
                {coverImageUrl ? (
                  <img
                    src={coverImageUrl}
                    alt="Xem trước ảnh đại diện"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-[10px] text-stone-400">
                    Chưa có ảnh
                  </div>
                )}
              </div>
              <div className="flex-1">
                <label className="mb-1 block text-[11px] text-stone-500">
                  Hoặc dán đường dẫn URL ảnh dự phòng:
                </label>
                <input
                  value={coverImageUrl.startsWith('data:') ? '' : coverImageUrl}
                  onChange={(e) => setCoverImageUrl(e.target.value)}
                  placeholder={
                    coverImageUrl.startsWith('data:')
                      ? 'Đã tải ảnh nén từ thiết bị (có thể thay bằng URL nếu muốn)'
                      : 'https://... hoặc /images/products/...'
                  }
                  className="input-lac text-[11px]"
                />
                {coverImageUrl.startsWith('data:') && (
                  <p className="mt-1 text-[10px] font-medium text-emerald-700">
                    ✓ Đã nạp ảnh chụp/tải từ thiết bị (nén JPEG 800px).
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Section 1: Separate Colors + 1 Image per color */}
          <div className="rounded-2xl border border-stone-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-lac-ink">
                <Palette className="h-4 w-4 text-lac-crimson" />
                1. Danh sách Màu sắc &amp; Ảnh riêng theo từng màu
              </div>
              <button
                type="button"
                onClick={addColorRow}
                className="inline-flex items-center gap-1 rounded-xl border border-lac-crimson/30 bg-lac-cream px-2.5 py-1 text-[11px] font-bold text-lac-crimson hover:bg-lac-crimson hover:text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm màu sắc
              </button>
            </div>
            <p className="mt-1 text-[11px] text-stone-500">
              Mỗi màu tải lên 1 ảnh duy nhất — hệ thống tự gán ảnh này cho tất cả các size cùng màu.
            </p>

            <div className="mt-3 space-y-2.5">
              {colors.map((entry, index) => (
                <div
                  key={entry.id}
                  className="flex flex-col gap-2.5 rounded-xl border border-stone-200 bg-stone-50/70 p-3 sm:flex-row sm:items-center"
                >
                  <div className="h-14 w-12 shrink-0 overflow-hidden rounded-lg border border-stone-200 bg-white">
                    {entry.image_url ? (
                      <img
                        src={entry.image_url}
                        alt={entry.color || `Màu ${index + 1}`}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-[9px] text-stone-400">
                        Chưa có
                      </div>
                    )}
                  </div>

                  <div className="grid flex-1 gap-2 sm:grid-cols-2">
                    <input
                      value={entry.color}
                      onChange={(e) =>
                        setColors((prev) =>
                          prev.map((c) => (c.id === entry.id ? { ...c, color: e.target.value } : c))
                        )
                      }
                      placeholder="Tên màu (VD: Đỏ Son, Xanh Lam...)"
                      className="input-lac bg-white font-semibold"
                    />
                    <input
                      value={entry.image_url.startsWith('data:') ? '' : entry.image_url}
                      onChange={(e) =>
                        setColors((prev) =>
                          prev.map((c) =>
                            c.id === entry.id ? { ...c, image_url: e.target.value } : c
                          )
                        )
                      }
                      placeholder={
                        entry.image_url.startsWith('data:')
                          ? 'Đã tải ảnh nén cho màu này'
                          : 'Dán URL ảnh màu này (tùy chọn)'
                      }
                      className="input-lac bg-white text-[11px]"
                    />
                  </div>

                  <div className="flex items-center gap-1.5">
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-lac-gold/60 bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-900 hover:bg-amber-100">
                      <Upload className="h-3.5 w-3.5" />
                      {compressingKey === entry.id ? 'Đang nén...' : 'Tải ảnh màu'}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleUploadColorImage(entry.id, e)}
                        className="hidden"
                      />
                    </label>
                    {colors.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeColorRow(entry.id)}
                        className="rounded-lg border border-red-200 bg-white p-1.5 text-red-600 hover:bg-red-50"
                        title="Xóa màu này"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Section 2: Separate Sizes & Stock */}
          <div className="rounded-2xl border border-stone-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-lac-ink">
                <Ruler className="h-4 w-4 text-lac-crimson" />
                2. Chọn Kích cỡ (Size) &amp; Số lượng tồn kho
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-lac-crimson">
                <Layers className="h-3.5 w-3.5" />
                {combinations.length} tổ hợp Màu × Size
              </span>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {ALL_SIZES.map((sz) => {
                const checked = selectedSizes.includes(sz);
                return (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => toggleSize(sz)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                      checked
                        ? 'border-lac-crimson bg-lac-crimson text-white shadow-sm'
                        : 'border-stone-200 bg-stone-50 text-stone-700 hover:border-lac-crimson/50'
                    }`}
                  >
                    <CheckSquare className="h-3.5 w-3.5" />
                    Size {sz}
                  </button>
                );
              })}
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label-lac">Tồn kho mặc định cho ô mới thêm</label>
                <input
                  type="number"
                  min={0}
                  value={defaultQty}
                  onChange={(e) => setDefaultQty(Math.max(0, Number(e.target.value)))}
                  className="input-lac font-bold"
                />
              </div>
              <div>
                <label className="label-lac">Định mức cảnh báo hết hàng</label>
                <input
                  type="number"
                  min={0}
                  value={minStockAlert}
                  onChange={(e) => setMinStockAlert(Math.max(0, Number(e.target.value)))}
                  className="input-lac"
                />
              </div>
            </div>

            {combinations.length > 0 && (
              <div className="mt-3 overflow-x-auto rounded-xl border border-stone-200">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-lac-cream/80 text-stone-600">
                    <tr>
                      <th className="px-3 py-2">Màu sắc</th>
                      <th className="px-3 py-2">Kích cỡ</th>
                      <th className="px-3 py-2">Ảnh áp dụng</th>
                      <th className="px-3 py-2">Số lượng sẵn sàng</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {combinations.map((combo) => (
                      <tr key={combo.key} className="bg-white">
                        <td className="px-3 py-1.5 font-semibold text-lac-ink">{combo.color}</td>
                        <td className="px-3 py-1.5 font-bold text-lac-crimson">{combo.size}</td>
                        <td className="px-3 py-1.5 text-stone-500">
                          {combo.image_url ? 'Ảnh riêng theo màu' : 'Dùng ảnh đại diện'}
                        </td>
                        <td className="px-3 py-1.5">
                          <input
                            type="number"
                            min={0}
                            value={combo.qty}
                            onChange={(e) =>
                              setQtyMap((prev) => ({
                                ...prev,
                                [combo.key]: Math.max(0, Number(e.target.value)),
                              }))
                            }
                            className="w-24 rounded-lg border border-stone-200 px-2 py-1 font-bold text-lac-ink focus:border-lac-crimson focus:outline-none"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div>
            <label className="label-lac">Câu chuyện chất liệu &amp; Làng nghề Việt</label>
            <textarea
              rows={2}
              value={culturalStory}
              onChange={(e) => setCulturalStory(e.target.value)}
              placeholder="Mô tả nguồn gốc dệt may thủ công tại làng nghề Việt Nam..."
              className="input-lac"
            />
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2 border-t border-stone-100 pt-4">
          <button type="button" onClick={onClose} className="btn-outline px-4 py-2 text-xs">
            Hủy
          </button>
          <button
            type="submit"
            disabled={saving || compressingKey !== null}
            className="btn-primary px-5 py-2 text-xs disabled:opacity-60"
          >
            {saving
              ? 'Đang lưu...'
              : editingProduct
              ? 'Lưu thay đổi sản phẩm & ảnh'
              : 'Tạo sản phẩm & sinh biến thể'}
          </button>
        </div>
      </form>
    </div>
  );
}
