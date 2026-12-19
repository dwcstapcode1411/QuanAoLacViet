'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  CalendarClock,
  Camera,
  CheckCircle2,
  Crown,
  Gift,
  Palette,
  RefreshCw,
  RotateCcw,
  Ruler,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Upload,
  UserCheck,
  Wand2,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { BODY_SHAPE_LABEL, formatVnd, UNDERTONE_LABEL } from '@/lib/format';
import { useApp } from '@/context/AppContext';
import { BodyShape, Gender, SkinUndertone, VariantSize } from '@/types';
import TryOnModal from '@/components/TryOnModal';

interface RecommendedItem {
  id: number;
  product_id: number;
  sku: string;
  color: string;
  size: VariantSize;
  available_qty: number;
  qr_token: string;
  product_name: string;
  listing_type: 'SALE_ONLY' | 'RENT_ONLY' | 'BOTH';
  base_price: number;
  rental_price_per_day: number;
  deposit_amount: number;
  material: string | null;
  image_url: string | null;
  category_name: string;
  available_colors?: Array<{ color: string; image_url: string | null }>;
  match_score: number;
  match_reasons: string[];
  outfit_reason?: string;
  pairing_note?: string;
}

interface AiRecommendResponse {
  log_id: number;
  intent: 'BUY' | 'RENT';
  occasion: string;
  analysis_source: 'GEMINI_VISION' | 'BMI_FALLBACK';
  model_used: string | null;
  fallback_notice: string | null;
  bmi: number | null;
  detected_undertone: SkinUndertone;
  detected_body_shape: BodyShape;
  face_shape: string;
  recommended_size: VariantSize;
  personal_analysis: string;
  privacy_note: string;
  advice: {
    undertone_note: string;
    body_shape_note: string;
    intent_note: string;
  };
  recommendations: RecommendedItem[];
  accessory: RecommendedItem | null;
}

const OCCASIONS = [
  'Lễ hội/Truyền thống',
  'Chụp kỷ yếu',
  'Đi học/Đi làm',
  'Dạo phố',
];

async function compressImageToBlob(source: File | HTMLCanvasElement): Promise<Blob> {
  if (source instanceof HTMLCanvasElement) {
    return new Promise((resolve, reject) => {
      source.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Không thể nén ảnh camera.'))),
        'image/jpeg',
        0.86
      );
    });
  }

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(source);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const maxDim = 960;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        if (width >= height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(source);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (b) => resolve(b || source),
        'image/jpeg',
        0.86
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(source);
    };
    img.src = objectUrl;
  });
}

export default function StylistExperience({
  mode = 'standard',
}: {
  mode?: 'standard' | 'kiosk';
}) {
  const isKiosk = mode === 'kiosk';
  const { user, addSaleItem, addRentalItem, refreshUser } = useApp();

  // Inputs
  const [intent, setIntent] = useState<'BUY' | 'RENT'>('RENT');
  const [occasion, setOccasion] = useState<string>('Lễ hội/Truyền thống');
  const [gender, setGender] = useState<Gender>('FEMALE');
  const [heightCm, setHeightCm] = useState<string>('162');
  const [weightKg, setWeightKg] = useState<string>('51');

  // RAM-only Image & Camera
  const [photoBlob, setPhotoBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [activePhotoDataUrl, setActivePhotoDataUrl] = useState<string | null>(null);
  const [selectedProfilePhoto, setSelectedProfilePhoto] = useState<string | null>(null);
  const [saveNewPhotoToProfile, setSaveNewPhotoToProfile] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Virtual AI Try-On modal state
  const [tryOnTarget, setTryOnTarget] = useState<{
    item: RecommendedItem;
    color: string;
  } | null>(null);
  const [cardTryOnColors, setCardTryOnColors] = useState<Record<number, string>>({});

  const savedProfilePhotos = !isKiosk ? user?.profile?.saved_tryon_photos || [] : [];

  // Manual override parameters
  const [manualUndertone, setManualUndertone] = useState<SkinUndertone | ''>('');
  const [manualBodyShape, setManualBodyShape] = useState<BodyShape | ''>('');

  // Results & UI Feedback
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AiRecommendResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Fitting reservation modal
  const [fittingTarget, setFittingTarget] = useState<RecommendedItem | null>(null);
  const [fitName, setFitName] = useState(user?.full_name || '');
  const [fitPhone, setFitPhone] = useState(user?.phone || '');
  const [fitTime, setFitTime] = useState(() => {
    const dt = new Date(Date.now() + 2 * 3600000);
    return dt.toISOString().slice(0, 16);
  });
  const [fitBusy, setFitBusy] = useState(false);

  // Kiosk 60-second inactivity reset countdown
  const [kioskSecondsLeft, setKioskSecondsLeft] = useState<number>(60);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const clearPreviewImage = useCallback(() => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setPreviewUrl(null);
    setPhotoBlob(null);
    setActivePhotoDataUrl(null);
    setSelectedProfilePhoto(null);
    setSaveNewPhotoToProfile(false);
  }, [previewUrl]);

  const blobToDataUrl = (blob: Blob): Promise<string> =>
    new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => resolve('');
      reader.readAsDataURL(blob);
    });

  const resetSession = useCallback(() => {
    stopCamera();
    clearPreviewImage();
    setResult(null);
    setManualUndertone('');
    setManualBodyShape('');
    setError(null);
    setToast(null);
    setFittingTarget(null);
    setKioskSecondsLeft(60);
    if (isKiosk) {
      setFitName('');
      setFitPhone('');
    }
  }, [stopCamera, clearPreviewImage, isKiosk]);

  useEffect(() => {
    if (!isKiosk && user?.profile) {
      if (user.profile.gender) setGender(user.profile.gender);
      if (user.profile.height_cm) setHeightCm(String(user.profile.height_cm));
      if (user.profile.weight_kg) setWeightKg(String(user.profile.weight_kg));
    }
    if (!isKiosk && user) {
      if (!fitName) setFitName(user.full_name);
      if (!fitPhone) setFitPhone(user.phone);
    }
  }, [user, isKiosk, fitName, fitPhone]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  // Kiosk 60-second countdown timer whenever session has result or photo
  useEffect(() => {
    if (!isKiosk) return;
    if (!result && !previewUrl) {
      setKioskSecondsLeft(60);
      return;
    }
    setKioskSecondsLeft(60);
    const interval = setInterval(() => {
      setKioskSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [isKiosk, result, previewUrl]);

  useEffect(() => {
    if (isKiosk && kioskSecondsLeft === 0 && (result || previewUrl)) {
      resetSession();
    }
  }, [isKiosk, kioskSecondsLeft, result, previewUrl, resetSession]);

  const touchKioskActivity = () => {
    if (isKiosk) setKioskSecondsLeft(60);
  };

  const startCamera = async () => {
    touchKioskActivity();
    setCameraError(null);
    setError(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Trình duyệt hiện tại không hỗ trợ Camera trực tiếp.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 960 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch (err) {
      setCameraError(
        (err as Error).message ||
          'Không thể mở Camera. Vui lòng cấp quyền hoặc chọn "Tải ảnh lên".'
      );
      setCameraActive(false);
    }
  };

  const captureFromCamera = async () => {
    touchKioskActivity();
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    const w = video.videoWidth || 640;
    const h = video.videoHeight || 480;
    const maxDim = 960;
    let targetW = w;
    let targetH = h;
    if (w > maxDim || h > maxDim) {
      if (w >= h) {
        targetH = Math.round((h * maxDim) / w);
        targetW = maxDim;
      } else {
        targetW = Math.round((w * maxDim) / h);
        targetH = maxDim;
      }
    }
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(video, 0, 0, targetW, targetH);
      const blob = await compressImageToBlob(canvas);
      const dataUrl = await blobToDataUrl(blob);
      clearPreviewImage();
      setPhotoBlob(blob);
      setActivePhotoDataUrl(dataUrl || null);
      setPreviewUrl(URL.createObjectURL(blob));
    }
    stopCamera();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    touchKioskActivity();
    const file = e.target.files?.[0];
    if (!file) return;
    stopCamera();
    const blob = await compressImageToBlob(file);
    const dataUrl = await blobToDataUrl(blob);
    clearPreviewImage();
    setPhotoBlob(blob);
    setActivePhotoDataUrl(dataUrl || null);
    setPreviewUrl(URL.createObjectURL(blob));
    e.target.value = '';
  };

  const handlePickProfilePhoto = (photo: string) => {
    touchKioskActivity();
    stopCamera();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setPhotoBlob(null);
    setSaveNewPhotoToProfile(false);
    setSelectedProfilePhoto(photo);
    setActivePhotoDataUrl(photo);
  };

  const runRecommendation = async (opts?: {
    overrideUndertone?: SkinUndertone | '';
    overrideBodyShape?: BodyShape | '';
    overrideOccasion?: string;
    overrideIntent?: 'BUY' | 'RENT';
    skipImage?: boolean;
  }) => {
    touchKioskActivity();
    setLoading(true);
    setError(null);
    setToast(null);

    const activeIntent = opts?.overrideIntent ?? intent;
    const activeOccasion = opts?.overrideOccasion ?? occasion;
    const activeUndertone =
      opts?.overrideUndertone !== undefined ? opts.overrideUndertone : manualUndertone;
    const activeBodyShape =
      opts?.overrideBodyShape !== undefined ? opts.overrideBodyShape : manualBodyShape;

    try {
      let res: AiRecommendResponse;
      if (photoBlob && !opts?.skipImage) {
        const fd = new FormData();
        fd.append('image', photoBlob, 'portrait.jpg');
        fd.append('intent', activeIntent);
        fd.append('occasion', activeOccasion);
        fd.append('gender', gender);
        if (heightCm) fd.append('height_cm', heightCm);
        if (weightKg) fd.append('weight_kg', weightKg);
        if (activeUndertone) fd.append('manual_undertone', activeUndertone);
        if (activeBodyShape) fd.append('manual_body_shape', activeBodyShape);
        fd.append('save_to_profile', isKiosk ? 'false' : 'true');
        fd.append(
          'save_new_photo_to_profile',
          !isKiosk && saveNewPhotoToProfile ? 'true' : 'false'
        );
        res = await apiFetch<AiRecommendResponse>('/api/ai/recommend', {
          method: 'POST',
          body: fd,
        });
      } else {
        res = await apiFetch<AiRecommendResponse>('/api/ai/recommend', {
          method: 'POST',
          body: JSON.stringify({
            image_base64:
              !opts?.skipImage && selectedProfilePhoto ? selectedProfilePhoto : undefined,
            intent: activeIntent,
            occasion: activeOccasion,
            gender,
            height_cm: heightCm ? Number(heightCm) : undefined,
            weight_kg: weightKg ? Number(weightKg) : undefined,
            manual_undertone: activeUndertone || undefined,
            manual_body_shape: activeBodyShape || undefined,
            face_shape: result?.face_shape || undefined,
            save_to_profile: isKiosk ? false : true,
          }),
        });
      }

      setResult(res);
      setManualUndertone(res.detected_undertone);
      setManualBodyShape(res.detected_body_shape);
      if (user && !isKiosk) {
        refreshUser();
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runRecommendation({
      overrideUndertone: '',
      overrideBodyShape: '',
    });
  };

  const handleManualRefilter = () => {
    runRecommendation({
      overrideUndertone: manualUndertone,
      overrideBodyShape: manualBodyShape,
      skipImage: true,
    });
  };

  const handleAddItem = (item: RecommendedItem, modeType: 'BUY' | 'RENT') => {
    touchKioskActivity();
    if (modeType === 'BUY') {
      addSaleItem({
        variant_id: item.id,
        product_id: item.product_id,
        product_name: item.product_name,
        sku: item.sku,
        color: item.color,
        size: item.size,
        unit_price: Number(item.base_price),
        quantity: 1,
        max_qty: item.available_qty,
        image_url: item.image_url,
      });
      setToast(`Đã thêm "${item.product_name}" (Size ${item.size}) vào giỏ hàng.`);
    } else {
      addRentalItem({
        variant_id: item.id,
        product_id: item.product_id,
        product_name: item.product_name,
        sku: item.sku,
        color: item.color,
        size: item.size,
        daily_price: Number(item.rental_price_per_day),
        deposit_price: Number(item.deposit_amount),
        quantity: 1,
        max_qty: item.available_qty,
        image_url: item.image_url,
      });
      setToast(`Đã thêm "${item.product_name}" (Size ${item.size}) vào giỏ Thuê đồ.`);
    }
  };

  const handleSubmitFitting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fittingTarget) return;
    touchKioskActivity();
    setFitBusy(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/cs/tickets', {
        method: 'POST',
        body: JSON.stringify({
          customer_name: fitName.trim(),
          customer_phone: fitPhone.trim(),
          reference_code: fittingTarget.sku,
          category: 'FITTING_BOOKING',
          notes: `Đặt lịch thử từ ${isKiosk ? 'Kiosk Cửa Hàng' : 'AI Stylist'}: ${
            fittingTarget.product_name
          } (${fittingTarget.sku}, Màu ${fittingTarget.color}, Size ${
            fittingTarget.size
          }). Hẹn thử lúc: ${fitTime.replace('T', ' ')}`,
        }),
      });
      setToast(res.message);
      setFittingTarget(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setFitBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-3xl border border-lac-gold/40 bg-gradient-to-br from-lac-crimson via-[#761E16] to-[#4A110B] p-6 text-lac-cream shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-amber-200">
              <Sparkles className="h-4 w-4 text-lac-gold" />
              {isKiosk
                ? 'Kiosk Phòng Thử Đồ Thông Minh — Quần Áo Lạc Việt'
                : 'Trợ Lý AI Stylist Lạc Việt'}
            </div>
            <h1 className="font-serif text-2xl font-bold sm:text-3xl">
              {isKiosk
                ? 'Chạm Để Nhận Gợi Ý Trang Phục Chuẩn Dáng Ngay Tại Kệ'
                : 'Gợi Ý Cổ Phục & Set Đồ Việt Chuẩn Dáng'}
            </h1>
            <p className="max-w-2xl text-xs text-amber-100/90 sm:text-sm">
              Chụp ảnh hoặc nhập số đo để nhận phân tích sắc da, vóc dáng và gợi ý những trang phục cùng phụ kiện thủ công phù hợp nhất đang sẵn hàng.
            </p>
          </div>

          {isKiosk ? (
            <div className="flex flex-col items-end gap-2">
              {(result || previewUrl) && (
                <div className="rounded-2xl bg-black/30 px-4 py-2 text-right">
                  <div className="text-[11px] text-amber-200">
                    Phiên làm việc tự làm mới sau
                  </div>
                  <div className="font-mono text-2xl font-extrabold text-lac-gold">
                    {kioskSecondsLeft}s
                  </div>
                </div>
              )}
              <button
                type="button"
                onClick={resetSession}
                className="inline-flex items-center gap-2 rounded-2xl bg-lac-gold px-5 py-3 text-sm font-extrabold text-lac-ink shadow-md transition active:scale-95"
              >
                <RotateCcw className="h-4 w-4" />
                Kết thúc &amp; Làm mới phiên
              </button>
            </div>
          ) : null}
        </div>

        {/* Mandatory Privacy Guarantee Badge */}
        <div className="mt-4 flex items-center gap-2.5 rounded-2xl border border-emerald-300/40 bg-emerald-950/50 px-4 py-2.5 text-xs font-semibold text-emerald-100">
          <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-300" />
          <span>
            Ảnh khuôn mặt &amp; dáng người của bạn được AI phân tích tức thì trên bộ nhớ và xóa ngay lập tức để bảo vệ quyền riêng tư
          </span>
        </div>
      </div>

      {/* Main Split Grid */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Input Panel */}
        <form
          onSubmit={handleFormSubmit}
          className="card-lac h-fit space-y-5 p-5 sm:p-6 lg:col-span-5"
        >
          {/* 1. Photo Capture / Upload */}
          <div className="space-y-3">
            <label className="text-xs font-bold uppercase tracking-wider text-lac-crimson">
              1. Ảnh khuôn mặt / toàn thân (Tùy chọn)
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={cameraActive ? stopCamera : startCamera}
                className={`flex items-center justify-center gap-2 rounded-2xl border font-bold transition ${
                  isKiosk ? 'py-4 text-base' : 'py-2.5 text-xs'
                } ${
                  cameraActive
                    ? 'border-red-300 bg-red-50 text-red-700'
                    : 'border-lac-crimson bg-lac-sand text-lac-crimson hover:bg-lac-crimson hover:text-white'
                }`}
              >
                <Camera className={isKiosk ? 'h-5 w-5' : 'h-4 w-4'} />
                {cameraActive ? 'Tắt Camera' : 'Mở Camera chụp'}
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`flex items-center justify-center gap-2 rounded-2xl border border-stone-300 bg-white font-bold text-lac-ink transition hover:border-lac-gold ${
                  isKiosk ? 'py-4 text-base' : 'py-2.5 text-xs'
                }`}
              >
                <Upload className={isKiosk ? 'h-5 w-5' : 'h-4 w-4'} />
                Tải ảnh lên
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>

            {cameraError && (
              <div className="rounded-xl bg-red-50 p-2.5 text-xs text-red-700">
                {cameraError}
              </div>
            )}

            {cameraActive && (
              <div className="space-y-2 rounded-2xl border border-lac-gold bg-black p-2">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="max-h-72 w-full rounded-xl object-cover"
                />
                <button
                  type="button"
                  onClick={captureFromCamera}
                  className={`w-full rounded-xl bg-lac-gold font-extrabold text-lac-ink ${
                    isKiosk ? 'py-4 text-base' : 'py-2.5 text-xs'
                  }`}
                >
                  Chụp ảnh ngay
                </button>
              </div>
            )}

            {!isKiosk && user && savedProfilePhotos.length > 0 && (
              <div className="rounded-2xl border border-amber-200 bg-lac-cream/65 p-3">
                <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold text-lac-crimson">
                  <UserCheck className="h-3.5 w-3.5 text-lac-gold" />
                  Chọn ảnh từ Hồ sơ của bạn:
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {savedProfilePhotos.map((photo, idx) => {
                    const active = selectedProfilePhoto === photo;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handlePickProfilePhoto(photo)}
                        className={`overflow-hidden rounded-xl border-2 transition ${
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

            {(previewUrl || selectedProfilePhoto) && !cameraActive && (
              <div className="relative overflow-hidden rounded-2xl border border-stone-200 bg-lac-cream p-2">
                <img
                  src={previewUrl || selectedProfilePhoto || ''}
                  alt="Ảnh xem trước"
                  className="mx-auto max-h-60 rounded-xl object-contain"
                />
                <button
                  type="button"
                  onClick={clearPreviewImage}
                  className="absolute right-4 top-4 rounded-full bg-black/70 p-1.5 text-white hover:bg-red-700"
                  title="Bỏ chọn ảnh"
                >
                  <X className="h-4 w-4" />
                </button>
                <div className="mt-1.5 text-center text-[11px] font-medium text-emerald-700">
                  {selectedProfilePhoto
                    ? 'Đang dùng ảnh đã lưu trong Hồ sơ cá nhân của bạn'
                    : 'Ảnh đang nằm tạm trong bộ nhớ trình duyệt & sẽ xóa ngay sau khi phân tích'}
                </div>
                {!isKiosk && user && photoBlob && !selectedProfilePhoto && (
                  <label className="mt-2 flex cursor-pointer items-center justify-center gap-1.5 text-[11px] font-bold text-lac-crimson">
                    <input
                      type="checkbox"
                      checked={saveNewPhotoToProfile}
                      onChange={(e) => setSaveNewPhotoToProfile(e.target.checked)}
                      className="accent-lac-crimson"
                    />
                    Lưu ảnh mới vào Hồ sơ (Thư viện Thử đồ AI)
                  </label>
                )}
              </div>
            )}
          </div>

          {/* 2. Intent & Occasion */}
          <div className="space-y-3 border-t border-stone-100 pt-4">
            <label className="text-xs font-bold uppercase tracking-wider text-lac-crimson">
              2. Nhu cầu &amp; Dịp mặc
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  touchKioskActivity();
                  setIntent('RENT');
                }}
                className={`flex items-center justify-center gap-2 rounded-2xl border font-bold transition ${
                  isKiosk ? 'py-4 text-base' : 'py-2.5 text-xs'
                } ${
                  intent === 'RENT'
                    ? 'border-lac-jade bg-lac-jade text-white shadow'
                    : 'border-stone-200 bg-stone-50 text-lac-ink'
                }`}
              >
                <CalendarClock className="h-4 w-4" />
                Thuê trang phục
              </button>
              <button
                type="button"
                onClick={() => {
                  touchKioskActivity();
                  setIntent('BUY');
                }}
                className={`flex items-center justify-center gap-2 rounded-2xl border font-bold transition ${
                  isKiosk ? 'py-4 text-base' : 'py-2.5 text-xs'
                } ${
                  intent === 'BUY'
                    ? 'border-lac-crimson bg-lac-crimson text-white shadow'
                    : 'border-stone-200 bg-stone-50 text-lac-ink'
                }`}
              >
                <ShoppingBag className="h-4 w-4" />
                Mua hàng
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {OCCASIONS.map((occ) => (
                <button
                  key={occ}
                  type="button"
                  onClick={() => {
                    touchKioskActivity();
                    setOccasion(occ);
                  }}
                  className={`rounded-xl border px-3 font-semibold transition ${
                    isKiosk ? 'py-3 text-sm' : 'py-2 text-xs'
                  } ${
                    occasion === occ
                      ? 'border-lac-crimson bg-lac-sand text-lac-crimson'
                      : 'border-stone-200 bg-white text-stone-700 hover:border-lac-gold'
                  }`}
                >
                  {occ}
                </button>
              ))}
            </div>
          </div>

          {/* 3. Measurements (BMI + Size helper) */}
          <div className="space-y-3 border-t border-stone-100 pt-4">
            <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-lac-crimson">
              <Ruler className="h-3.5 w-3.5" />
              3. Số đo cơ thể (Tùy chọn)
            </label>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="label-lac">Giới tính</label>
                <select
                  value={gender}
                  onChange={(e) => {
                    touchKioskActivity();
                    setGender(e.target.value as Gender);
                  }}
                  className={`input-lac ${isKiosk ? 'py-3 text-sm' : 'text-xs'}`}
                >
                  <option value="FEMALE">Nữ</option>
                  <option value="MALE">Nam</option>
                  <option value="OTHER">Khác</option>
                </select>
              </div>
              <div>
                <label className="label-lac">Chiều cao (cm)</label>
                <input
                  type="number"
                  min={130}
                  max={210}
                  value={heightCm}
                  onChange={(e) => {
                    touchKioskActivity();
                    setHeightCm(e.target.value);
                  }}
                  className={`input-lac ${isKiosk ? 'py-3 text-sm' : 'text-xs'}`}
                />
              </div>
              <div>
                <label className="label-lac">Cân nặng (kg)</label>
                <input
                  type="number"
                  min={30}
                  max={150}
                  value={weightKg}
                  onChange={(e) => {
                    touchKioskActivity();
                    setWeightKg(e.target.value);
                  }}
                  className={`input-lac ${isKiosk ? 'py-3 text-sm' : 'text-xs'}`}
                />
              </div>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className={`btn-primary w-full shadow-md disabled:opacity-60 ${
              isKiosk ? 'py-4 text-base' : 'py-3.5 text-sm'
            }`}
          >
            <Sparkles className="h-5 w-5 text-lac-gold" />
            {loading
              ? 'AI Stylist đang phân tích & chọn set đồ phù hợp...'
              : photoBlob
              ? 'Phân tích Ảnh & Gợi ý Set Đồ Ngay'
              : 'Tính Size & Gợi Ý Set Đồ Việt'}
          </button>
        </form>

        {/* Right Result Area */}
        <div className="space-y-5 lg:col-span-7">
          {toast && (
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-900">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" />
                <span>{toast}</span>
              </div>
              {!isKiosk && (
                <Link href="/cart" className="btn-outline px-3 py-1.5 text-xs">
                  Tới Giỏ hàng →
                </Link>
              )}
            </div>
          )}

          {!result ? (
            <div className="card-lac flex min-h-[420px] flex-col items-center justify-center border-dashed p-8 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-lac-sand text-lac-crimson">
                <Crown className="h-9 w-9 text-lac-gold" />
              </div>
              <h2 className="mt-4 font-serif text-2xl font-bold text-lac-crimson">
                Set Đồ Di Sản Dành Riêng Cho Bạn
              </h2>
              <p className="mt-2 max-w-md text-sm text-stone-600">
                Chọn ảnh hoặc nhập chiều cao / cân nặng ở cột bên trái, sau đó nhấn{' '}
                <strong>Phân tích</strong> để nhận <strong>Top 3 trang phục chính</strong> +{' '}
                <strong>1 phụ kiện thủ công</strong> đang sẵn có trên kệ!
              </p>
            </div>
          ) : (
            <>
              {/* Result Summary Card + Personal Analysis */}
              <div className="card-lac border-lac-gold/50 p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-2">
                    <span className="rounded-full bg-lac-crimson px-3 py-1 text-xs font-bold text-white">
                      <Palette className="mr-1 inline h-3.5 w-3.5" />
                      {UNDERTONE_LABEL[result.detected_undertone]}
                    </span>
                    <span className="rounded-full bg-lac-jade px-3 py-1 text-xs font-bold text-white">
                      {BODY_SHAPE_LABEL[result.detected_body_shape]}
                    </span>
                    <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-950">
                      Khuôn mặt: {result.face_shape}
                    </span>
                    <span className="rounded-full bg-lac-ink px-3 py-1 text-xs font-bold text-lac-gold">
                      Size đề xuất: {result.recommended_size}
                    </span>
                  </div>
                  <span className="font-mono text-[10px] font-semibold text-stone-500">
                    {result.analysis_source === 'GEMINI_VISION'
                      ? 'Phân tích hình ảnh AI'
                      : 'Theo số đo chuẩn'}
                  </span>
                </div>

                {result.fallback_notice && (
                  <div className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    Đề xuất theo thông số chiều cao và cân nặng hiện tại.
                  </div>
                )}

                <div className="mt-4 rounded-2xl border border-stone-200 bg-lac-cream/70 p-4 text-sm leading-relaxed text-lac-ink">
                  <div className="mb-1 text-xs font-bold uppercase tracking-wider text-lac-crimson">
                    Nhận xét từ AI Stylist Lạc Việt
                  </div>
                  <p>{result.personal_analysis}</p>
                  <p className="mt-2 text-xs text-lac-jade font-semibold">
                    • {result.advice.intent_note}
                  </p>
                </div>

                {/* Manual Override Box */}
                <div className="mt-4 rounded-2xl border border-stone-200 bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-lac-ink">
                      <SlidersHorizontal className="h-4 w-4 text-lac-crimson" />
                      Chỉnh sửa thủ công thông số để lọc lại gợi ý
                    </span>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={handleManualRefilter}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-lac-crimson px-3.5 py-1.5 text-xs font-bold text-white hover:bg-lac-terracotta disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                      Lọc lại gợi ý ngay
                    </button>
                  </div>

                  <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className="label-lac">Sắc da (Undertone)</label>
                      <select
                        value={manualUndertone}
                        onChange={(e) => {
                          touchKioskActivity();
                          setManualUndertone(e.target.value as SkinUndertone);
                        }}
                        className="input-lac text-xs"
                      >
                        {Object.entries(UNDERTONE_LABEL).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="label-lac">Dáng người (Body Shape)</label>
                      <select
                        value={manualBodyShape}
                        onChange={(e) => {
                          touchKioskActivity();
                          setManualBodyShape(e.target.value as BodyShape);
                        }}
                        className="input-lac text-xs"
                      >
                        {Object.entries(BODY_SHAPE_LABEL).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              </div>

              {/* Top 3 Main Outfits */}
              <div className="space-y-3">
                <h2 className="font-serif text-lg font-bold text-lac-crimson">
                  Top {result.recommendations.length} Trang Phục Chính Đang Sẵn Kho (
                  {result.intent === 'RENT' ? 'Cho thuê' : 'Mua hàng'})
                </h2>

                <div className="grid gap-4 md:grid-cols-3">
                  {result.recommendations.map((item, idx) => {
                    const colorsList =
                      item.available_colors && item.available_colors.length > 0
                        ? item.available_colors
                        : [{ color: item.color, image_url: item.image_url }];
                    const activeTryOnColor =
                      cardTryOnColors[item.id] || item.color || colorsList[0].color;
                    const activeColorObj = colorsList.find(
                      (c) => c.color.toLowerCase() === activeTryOnColor.toLowerCase()
                    );
                    const displayImg =
                      activeColorObj?.image_url ||
                      item.image_url ||
                      '/images/products/ao-dai-ngu-than.svg';

                    return (
                    <div
                      key={item.id}
                      className="card-lac flex flex-col justify-between p-4"
                    >
                      <div className="space-y-2.5">
                        <div className="relative overflow-hidden rounded-xl border border-stone-100 bg-lac-sand">
                          <img
                            src={displayImg}
                            alt={item.product_name}
                            className="h-44 w-full object-cover"
                          />
                          <span className="absolute left-2 top-2 rounded-full bg-lac-crimson px-2.5 py-0.5 text-[10px] font-bold text-white">
                            Top #{idx + 1} • {item.match_score}%
                          </span>
                          <span className="absolute right-2 top-2 rounded-full bg-white/95 px-2 py-0.5 text-[10px] font-bold text-lac-jade shadow">
                            Còn {item.available_qty} trên kệ
                          </span>
                        </div>

                        <div>
                          <Link
                            href={`/products/${item.product_id}`}
                            className="font-serif text-sm font-bold text-lac-ink hover:text-lac-crimson"
                          >
                            {item.product_name}
                          </Link>
                          <div className="text-xs text-stone-500">
                            {activeTryOnColor} • Size <strong>{item.size}</strong>
                          </div>
                          {colorsList.length > 1 && (
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {colorsList.map((c) => (
                                <button
                                  key={c.color}
                                  type="button"
                                  onClick={() =>
                                    setCardTryOnColors((prev) => ({
                                      ...prev,
                                      [item.id]: c.color,
                                    }))
                                  }
                                  className={`rounded-lg border px-2 py-0.5 text-[10px] font-semibold transition ${
                                    c.color.toLowerCase() === activeTryOnColor.toLowerCase()
                                      ? 'border-lac-crimson bg-lac-crimson text-white'
                                      : 'border-stone-200 bg-white text-stone-600 hover:border-lac-gold'
                                  }`}
                                >
                                  {c.color}
                                </button>
                              ))}
                            </div>
                          )}
                          {item.outfit_reason && (
                            <p className="mt-1.5 text-[11px] leading-snug text-stone-600">
                              {item.outfit_reason}
                            </p>
                          )}
                        </div>

                        <div className="text-xs font-bold text-lac-crimson">
                          {result.intent === 'RENT'
                            ? `${formatVnd(item.rental_price_per_day)}/ngày (Cọc ${formatVnd(
                                item.deposit_amount
                              )})`
                            : formatVnd(item.base_price)}
                        </div>
                      </div>

                      <div className="mt-3 space-y-2 border-t border-stone-100 pt-3">
                        <button
                          type="button"
                          onClick={() => {
                            touchKioskActivity();
                            setTryOnTarget({ item, color: activeTryOnColor });
                          }}
                          className={`inline-flex w-full items-center justify-center gap-1.5 rounded-2xl border border-lac-gold bg-gradient-to-r from-amber-50 to-lac-cream font-bold text-lac-crimson shadow-sm transition hover:from-amber-100 hover:to-lac-sand ${
                            isKiosk ? 'py-3 text-sm' : 'py-2 text-xs'
                          }`}
                        >
                          <Wand2 className="h-3.5 w-3.5 text-lac-gold" />
                          Ghép ảnh mặc thử AI
                        </button>
                        {!isKiosk && (
                          <button
                            type="button"
                            onClick={() => handleAddItem(item, result.intent)}
                            className="btn-primary w-full py-2 text-xs"
                          >
                            {result.intent === 'RENT'
                              ? 'Thêm vào giỏ Thuê'
                              : 'Thêm vào giỏ Mua'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            touchKioskActivity();
                            setFittingTarget(item);
                          }}
                          className={`btn-outline w-full ${
                            isKiosk ? 'py-3 text-sm font-bold' : 'py-2 text-xs'
                          }`}
                        >
                          Đặt lịch thử tại cửa hàng
                        </button>
                      </div>
                    </div>
                  );
                  })}
                </div>
              </div>

              {/* 1 Cross-sell Handmade Accessory */}
              {result.accessory && (
                <div className="rounded-3xl border-2 border-lac-gold/60 bg-gradient-to-r from-amber-50 to-lac-sand/80 p-5 shadow-sm">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider text-lac-crimson">
                    <Gift className="h-4 w-4 text-lac-gold" />
                    Phụ Kiện Thủ Công Phối Kèm Hoàn Thiện Set Đồ
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                      <img
                        src={
                          result.accessory.image_url ||
                          '/images/products/khan-lua-van-phuc.svg'
                        }
                        alt={result.accessory.product_name}
                        className="h-20 w-20 rounded-2xl border border-amber-200 object-cover"
                      />
                      <div className="max-w-md space-y-1">
                        <h3 className="font-serif text-base font-bold text-lac-ink">
                          {result.accessory.product_name}
                        </h3>
                        <div className="text-xs text-stone-600">
                          {result.accessory.color} •{' '}
                          <strong className="text-lac-crimson">
                            {formatVnd(result.accessory.base_price)}
                          </strong>{' '}
                          • Còn sẵn {result.accessory.available_qty} chiếc
                        </div>
                        {result.accessory.pairing_note && (
                          <p className="text-xs text-stone-700">
                            {result.accessory.pairing_note}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {!isKiosk && (
                        <button
                          type="button"
                          onClick={() => handleAddItem(result.accessory!, 'BUY')}
                          className="btn-primary px-4 py-2.5 text-xs"
                        >
                          <ShoppingBag className="h-3.5 w-3.5" />
                          Thêm phụ kiện vào giỏ
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          touchKioskActivity();
                          setFittingTarget(result.accessory);
                        }}
                        className={`btn-outline ${
                          isKiosk ? 'px-5 py-3 text-sm font-bold' : 'px-4 py-2.5 text-xs'
                        }`}
                      >
                        Thử kèm tại quầy
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Modal: Book Fitting at Store */}
      {fittingTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSubmitFitting}
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <h3 className="font-serif text-xl font-bold text-lac-crimson">
                Đặt Lịch Thử Đồ Tại Cửa Hàng
              </h3>
              <button
                type="button"
                onClick={() => setFittingTarget(null)}
                className="p-1 text-stone-400 hover:text-lac-crimson"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <div className="rounded-xl bg-lac-cream p-3">
                <div className="font-bold text-lac-ink">{fittingTarget.product_name}</div>
                <div className="text-stone-600">
                  Màu {fittingTarget.color} • Size {fittingTarget.size} • SKU{' '}
                  <span className="font-mono">{fittingTarget.sku}</span>
                </div>
              </div>
              <div>
                <label className="label-lac">Họ và tên khách hàng *</label>
                <input
                  required
                  value={fitName}
                  onChange={(e) => setFitName(e.target.value)}
                  placeholder="Nguyễn Thị Mai"
                  className="input-lac"
                />
              </div>
              <div>
                <label className="label-lac">Số điện thoại *</label>
                <input
                  required
                  value={fitPhone}
                  onChange={(e) => setFitPhone(e.target.value)}
                  placeholder="09xx xxx xxx"
                  className="input-lac"
                />
              </div>
              <div>
                <label className="label-lac">Thời gian ghé thử dự kiến</label>
                <input
                  type="datetime-local"
                  value={fitTime}
                  onChange={(e) => setFitTime(e.target.value)}
                  className="input-lac"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFittingTarget(null)}
                className="btn-outline text-xs"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={fitBusy}
                className="btn-primary text-xs disabled:opacity-50"
              >
                {fitBusy ? 'Đang gửi...' : 'Xác nhận giữ đồ thử'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Virtual AI Try-On */}
      {tryOnTarget && (
        <TryOnModal
          open={Boolean(tryOnTarget)}
          onClose={() => setTryOnTarget(null)}
          productId={tryOnTarget.item.product_id}
          productName={tryOnTarget.item.product_name}
          material={tryOnTarget.item.material}
          availableColors={
            tryOnTarget.item.available_colors && tryOnTarget.item.available_colors.length > 0
              ? tryOnTarget.item.available_colors
              : [{ color: tryOnTarget.item.color, image_url: tryOnTarget.item.image_url }]
          }
          defaultColor={tryOnTarget.color}
          initialPhotoDataUrl={activePhotoDataUrl}
          isKiosk={isKiosk}
          onAddToCart={
            !isKiosk
              ? (chosenColor) => {
                  const target = tryOnTarget.item;
                  handleAddItem({ ...target, color: chosenColor }, result?.intent || 'BUY');
                }
              : undefined
          }
        />
      )}
    </div>
  );
}
