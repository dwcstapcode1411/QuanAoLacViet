'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Download,
  Loader2,
  Palette,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { compressImageFileToDataUrl } from '@/lib/imageUtils';
import { useApp } from '@/context/AppContext';

export interface TryOnColorOption {
  color: string;
  image_url?: string | null;
}

interface TryOnModalProps {
  open: boolean;
  onClose: () => void;
  productId: number;
  productName: string;
  material?: string | null;
  availableColors: TryOnColorOption[];
  defaultColor?: string;
  initialPhotoDataUrl?: string | null;
  isKiosk?: boolean;
  onSelectColor?: (color: string) => void;
  onAddToCart?: (color: string) => void;
}

export default function TryOnModal({
  open,
  onClose,
  productId,
  productName,
  material,
  availableColors,
  defaultColor,
  initialPhotoDataUrl,
  isKiosk = false,
  onSelectColor,
  onAddToCart,
}: TryOnModalProps) {
  const { user, refreshUser } = useApp();
  const savedProfilePhotos = useMemo(
    () => (!isKiosk ? user?.profile?.saved_tryon_photos || [] : []),
    [isKiosk, user?.profile?.saved_tryon_photos]
  );

  const [selectedColor, setSelectedColor] = useState(
    defaultColor || availableColors[0]?.color || 'Mặc định'
  );
  const [customerPhoto, setCustomerPhoto] = useState<string>('');
  const [saveToProfile, setSaveToProfile] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [resultImage, setResultImage] = useState<string | null>(null);
  const [resultNote, setResultNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelectedColor(defaultColor || availableColors[0]?.color || 'Mặc định');
    setResultImage(null);
    setResultNote(null);
    setError(null);
    setSaveToProfile(false);
    if (initialPhotoDataUrl) {
      setCustomerPhoto(initialPhotoDataUrl);
    } else if (savedProfilePhotos.length > 0) {
      setCustomerPhoto(savedProfilePhotos[0]);
    } else {
      setCustomerPhoto('');
    }
  }, [open, defaultColor, availableColors, initialPhotoDataUrl, savedProfilePhotos]);

  if (!open) return null;

  const activeColorOption = availableColors.find(
    (c) => c.color.toLowerCase() === selectedColor.toLowerCase()
  );

  const handleUploadNewPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCompressing(true);
    setError(null);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 720, 0.82);
      setCustomerPhoto(dataUrl);
      setResultImage(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xử lý ảnh tải lên.');
    } finally {
      setCompressing(false);
    }
  };

  const handleGenerateTryOn = async () => {
    if (!customerPhoto) {
      setError('Vui lòng chọn ảnh từ Hồ sơ hoặc tải ảnh chân dung / toàn thân rõ nét.');
      return;
    }
    setGenerating(true);
    setError(null);
    setResultImage(null);
    try {
      const res = await apiFetch<{
        try_on_image: string;
        product_name: string;
        color: string;
        note?: string | null;
      }>('/api/ai/try-on', {
        method: 'POST',
        body: JSON.stringify({
          image_base64: customerPhoto,
          product_id: productId,
          color: selectedColor,
          save_new_photo_to_profile: Boolean(user && !isKiosk && saveToProfile),
        }),
      });
      setResultImage(res.try_on_image);
      setResultNote(res.note || null);
      if (user && !isKiosk && saveToProfile) {
        await refreshUser();
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể ghép ảnh mặc thử lúc này. Vui lòng thử lại.'
      );
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm sm:p-5">
      <div className="max-h-[93vh] w-full max-w-4xl overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl sm:p-7">
        <div className="flex items-start justify-between gap-3 border-b border-stone-200 pb-3.5">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-lac-cream px-3 py-1 text-[11px] font-bold text-lac-crimson">
              <Sparkles className="h-3.5 w-3.5 text-lac-gold" />
              Phòng Thử Đồ Ảo AI Lạc Việt
            </div>
            <h3 className="mt-1.5 font-serif text-xl font-bold text-lac-ink">
              Ghép Ảnh Mặc Thử: {productName}
            </h3>
            {material && (
              <p className="text-xs text-stone-500">Chất liệu: {material}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-stone-400 hover:bg-stone-100 hover:text-lac-crimson"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-[11px] text-emerald-900">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
          <span>
            Ảnh chân dung của bạn được AI xử lý trực tiếp trên RAM để ghép trang phục và xóa khỏi bộ nhớ máy chủ ngay sau khi trả kết quả.
          </span>
        </div>

        {error && (
          <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800">
            {error}
          </div>
        )}

        <div className="mt-5 grid gap-6 lg:grid-cols-12">
          {/* Left: Inputs */}
          <div className="space-y-4 lg:col-span-6">
            {/* Color picker */}
            <div className="rounded-2xl border border-stone-200 bg-lac-cream/35 p-4">
              <div className="flex items-center gap-1.5 text-xs font-bold text-lac-ink">
                <Palette className="h-4 w-4 text-lac-crimson" />
                1. Chọn màu sắc trang phục muốn mặc thử
              </div>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {(availableColors.length > 0
                  ? availableColors
                  : [{ color: selectedColor, image_url: null }]
                ).map((c) => {
                  const active = c.color.toLowerCase() === selectedColor.toLowerCase();
                  return (
                    <button
                      key={c.color}
                      type="button"
                      onClick={() => {
                        setSelectedColor(c.color);
                        onSelectColor?.(c.color);
                      }}
                      className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                        active
                          ? 'border-lac-crimson bg-lac-crimson text-white shadow-sm'
                          : 'border-stone-200 bg-white text-lac-ink hover:border-lac-crimson/50'
                      }`}
                    >
                      {c.image_url && (
                        <img
                          src={c.image_url}
                          alt={c.color}
                          className="h-5 w-5 rounded object-cover"
                        />
                      )}
                      {c.color}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Customer Photo Picker */}
            <div className="rounded-2xl border border-stone-200 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-lac-ink">
                  <Camera className="h-4 w-4 text-lac-crimson" />
                  2. Ảnh chân dung / vóc dáng của bạn
                </div>
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-lac-crimson px-3 py-1.5 text-[11px] font-bold text-white hover:bg-lac-crimson-dark">
                  <Upload className="h-3.5 w-3.5" />
                  {compressing ? 'Đang nén...' : 'Tải ảnh mới'}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleUploadNewPhoto}
                    className="hidden"
                  />
                </label>
              </div>

              {!isKiosk && user && savedProfilePhotos.length > 0 && (
                <div className="mt-3">
                  <div className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold text-stone-600">
                    <UserCheck className="h-3.5 w-3.5 text-lac-gold" />
                    Chọn ảnh từ Hồ sơ của bạn:
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {savedProfilePhotos.map((photo, idx) => {
                      const active = customerPhoto === photo;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setCustomerPhoto(photo);
                            setResultImage(null);
                          }}
                          className={`relative overflow-hidden rounded-xl border-2 transition ${
                            active
                              ? 'border-lac-crimson ring-2 ring-lac-crimson/30'
                              : 'border-stone-200 hover:border-lac-gold'
                          }`}
                        >
                          <img
                            src={photo}
                            alt={`Ảnh hồ sơ ${idx + 1}`}
                            className="h-16 w-full object-cover"
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="mt-3 flex items-center gap-3 rounded-xl border border-stone-100 bg-stone-50 p-2.5">
                <div className="h-24 w-20 shrink-0 overflow-hidden rounded-lg border border-stone-200 bg-white">
                  {customerPhoto ? (
                    <img
                      src={customerPhoto}
                      alt="Ảnh khách hàng"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center p-1 text-center text-[10px] text-stone-400">
                      Chưa chọn ảnh
                    </div>
                  )}
                </div>
                <div className="text-xs text-stone-600">
                  <p className="font-semibold text-lac-ink">Gợi ý để AI ghép tự nhiên nhất:</p>
                  <p className="mt-0.5 text-[11px]">
                    Chọn ảnh đứng thẳng, đủ sáng, nhìn rõ mặt và phần thân trên hoặc toàn thân.
                  </p>
                  {!isKiosk && user && customerPhoto && !savedProfilePhotos.includes(customerPhoto) && (
                    <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-lac-crimson">
                      <input
                        type="checkbox"
                        checked={saveToProfile}
                        onChange={(e) => setSaveToProfile(e.target.checked)}
                        className="accent-lac-crimson"
                      />
                      Lưu ảnh mới vào Hồ sơ cá nhân
                    </label>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleGenerateTryOn}
              disabled={generating || !customerPhoto}
              className="btn-primary w-full py-3 text-sm disabled:opacity-60"
            >
              {generating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Đang ghép ảnh mặc thử AI (~10–20 giây)...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Bắt đầu Ghép ảnh mặc thử ({selectedColor})
                </>
              )}
            </button>
          </div>

          {/* Right: Result preview */}
          <div className="flex flex-col justify-between rounded-2xl border border-amber-200 bg-gradient-to-br from-lac-cream/60 to-white p-4 lg:col-span-6">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wide text-lac-crimson">
                  Kết quả mặc thử AI
                </span>
                {activeColorOption?.image_url && (
                  <span className="text-[11px] text-stone-500">Màu: {selectedColor}</span>
                )}
              </div>

              <div className="mt-3 flex min-h-[300px] items-center justify-center overflow-hidden rounded-2xl border border-stone-200 bg-white">
                {generating ? (
                  <div className="space-y-2 p-6 text-center">
                    <Loader2 className="mx-auto h-10 w-10 animate-spin text-lac-crimson" />
                    <p className="text-xs font-semibold text-lac-ink">
                      AI Lạc Việt đang dựng chất liệu vải &amp; ánh sáng phù hợp dáng bạn...
                    </p>
                  </div>
                ) : resultImage ? (
                  <img
                    src={resultImage}
                    alt={`Kết quả mặc thử ${productName}`}
                    className="max-h-[420px] w-full object-contain"
                  />
                ) : (
                  <div className="p-6 text-center text-xs text-stone-500">
                    <Sparkles className="mx-auto mb-2 h-8 w-8 text-lac-gold/70" />
                    Chọn màu sắc + ảnh của bạn ở bên trái rồi nhấn{' '}
                    <strong>“Bắt đầu Ghép ảnh mặc thử”</strong> để xem trước diện mạo.
                  </div>
                )}
              </div>

              {resultNote && (
                <p className="mt-2.5 flex items-start gap-1.5 rounded-xl bg-emerald-50 p-2.5 text-[11px] text-emerald-900">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
                  <span>{resultNote}</span>
                </p>
              )}
            </div>

            {resultImage && (
              <div className="mt-4 flex flex-wrap gap-2">
                <a
                  href={resultImage}
                  download={`lacviet-tryon-${productId}.png`}
                  className="btn-outline flex-1 py-2.5 text-xs"
                >
                  <Download className="h-4 w-4" />
                  Tải ảnh tham khảo
                </a>
                {onAddToCart && (
                  <button
                    type="button"
                    onClick={() => {
                      onAddToCart(selectedColor);
                      onClose();
                    }}
                    className="btn-primary flex-1 py-2.5 text-xs"
                  >
                    <ShoppingBag className="h-4 w-4" />
                    Thêm màu {selectedColor} vào giỏ
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
