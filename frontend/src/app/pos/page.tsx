'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CalendarClock,
  CheckCircle2,
  Clock,
  Coins,
  CreditCard,
  Lock,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingBag,
  Sparkles,
  Tag,
  Trash2,
  UserCheck,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import RoleGate from '@/components/RoleGate';
import { apiFetch } from '@/lib/api';
import {
  BODY_SHAPE_LABEL,
  formatDateOnly,
  formatDateTime,
  formatVnd,
  RENTAL_STATUS_LABEL,
  TICKET_STATUS_LABEL,
  TIER_LABEL,
  UNDERTONE_LABEL,
} from '@/lib/format';
import {
  CsTicketRecord,
  CustomerProfile,
  LoyaltyTier,
  PosShiftRecord,
  Product,
  ProductVariant,
  Promotion,
  RentalRecord,
  SystemConfig,
} from '@/types';

const LS_POS_PRODUCTS = 'lacviet_pos_cache_products';
const LS_POS_PROMOS = 'lacviet_pos_cache_promos';
const LS_OFFLINE_QUEUE = 'offline_orders_queue';

interface PosBillItem {
  product: Product;
  variant: ProductVariant;
  quantity: number;
}

interface LookedUpMember {
  id: number;
  full_name: string;
  email: string;
  phone: string;
  member_code: string | null;
  points_balance: number;
  total_spent: number;
  tier: LoyaltyTier | null;
  profile: CustomerProfile | null;
}

interface OfflineQueuedOrder {
  offline_code: string;
  created_at: string;
  channel: 'POS_OFFLINE';
  payment_method: 'CASH';
  customer_id: number | null;
  member_code?: string;
  promotion_code?: string;
  points_redeemed: number;
  shift_id: number | null;
  shipping_address: string;
  items: Array<{ variant_id: number; quantity: number }>;
  summary_lines: Array<{ label: string; quantity: number; subtotal: number }>;
  total_amount: number;
}

interface ThermalReceipt {
  kind: 'SALE' | 'RENTAL' | 'OFFLINE_QUEUED';
  code: string;
  created_at: string;
  customer_name: string;
  customer_phone: string;
  payment_method: string;
  promo_code?: string | null;
  discount_amount: number;
  points_redeemed: number;
  total_amount: number;
  deposit_amount?: number;
  deposit_waived?: boolean;
  rental_period?: string;
  earned_points?: number;
  lines: Array<{ name: string; qty: number; price: number }>;
}

export default function PosPage() {
  const [isOfflineMode, setIsOfflineMode] = useState(false);
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueuedOrder[]>([]);
  const [syncingOffline, setSyncingOffline] = useState(false);

  // Catalog & Promos (cached for offline)
  const [products, setProducts] = useState<Product[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [sysConfig, setSysConfig] = useState<SystemConfig>({
    loyalty_earn_rate_vnd: 10000,
    loyalty_point_value_vnd: 500,
    rental_late_penalty_per_day: 50000,
    loyalty_silver_threshold: 1500000,
    loyalty_gold_threshold: 4000000,
  });

  // Shift state
  const [currentShift, setCurrentShift] = useState<PosShiftRecord | null>(null);
  const [openingCash, setOpeningCash] = useState(2000000);
  const [closingCash, setClosingCash] = useState(2000000);
  const [openShiftModal, setOpenShiftModal] = useState(false);
  const [closeShiftModal, setCloseShiftModal] = useState(false);

  // Member lookup
  const [memberQuery, setMemberQuery] = useState('');
  const [linkedMember, setLinkedMember] = useState<LookedUpMember | null>(null);
  const [walkInName, setWalkInName] = useState('');
  const [walkInPhone, setWalkInPhone] = useState('');

  // Product Grid & Tabs
  const [activeTab, setActiveTab] = useState<'checkout' | 'returns' | 'fittings'>(
    'checkout'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [posMode, setPosMode] = useState<'SALE' | 'RENTAL'>('SALE');
  const [billItems, setBillItems] = useState<PosBillItem[]>([]);

  // Checkout controls
  const [selectedPromoCode, setSelectedPromoCode] = useState('');
  const [useLoyaltyPoints, setUseLoyaltyPoints] = useState(false);
  const [pointsToRedeem, setPointsToRedeem] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'QR_TRANSFER'>('CASH');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(
    new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10)
  );
  const [checkoutBusy, setCheckoutBusy] = useState(false);

  // Returns & Fitting tickets
  const [rentals, setRentals] = useState<RentalRecord[]>([]);
  const [returnSearch, setReturnSearch] = useState('');
  const [returnPenaltyOverride, setReturnPenaltyOverride] = useState<
    Record<number, string>
  >({});
  const [returnNoteInput, setReturnNoteInput] = useState<Record<number, string>>({});
  const [fittingTickets, setFittingTickets] = useState<CsTicketRecord[]>([]);
  const [showResolvedFittings, setShowResolvedFittings] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [receipt, setReceipt] = useState<ThermalReceipt | null>(null);

  // Load cached offline queue & cached products on mount
  useEffect(() => {
    try {
      const qRaw = localStorage.getItem(LS_OFFLINE_QUEUE);
      if (qRaw) setOfflineQueue(JSON.parse(qRaw));
      const pRaw = localStorage.getItem(LS_POS_PRODUCTS);
      if (pRaw) setProducts(JSON.parse(pRaw));
      const prRaw = localStorage.getItem(LS_POS_PROMOS);
      if (prRaw) setPromotions(JSON.parse(prRaw));
    } catch {
      // ignore corrupted cache
    }
  }, []);

  const persistOfflineQueue = (next: OfflineQueuedOrder[]) => {
    setOfflineQueue(next);
    try {
      localStorage.setItem(LS_OFFLINE_QUEUE, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  };

  const loadLivePosData = useCallback(async () => {
    if (isOfflineMode) return;
    try {
      const [prodRes, promoRes, cfgRes, shiftRes, rntRes, ticketRes] =
        await Promise.all([
          apiFetch<{ products: Product[] }>('/api/products'),
          apiFetch<{ promotions: Promotion[] }>('/api/promotions/active'),
          apiFetch<{ config: SystemConfig }>('/api/loyalty/config'),
          apiFetch<{ shift: PosShiftRecord | null }>('/api/shifts/current'),
          apiFetch<{ rentals: RentalRecord[] }>('/api/rentals'),
          apiFetch<{ tickets: CsTicketRecord[] }>(
            '/api/cs/tickets?category=FITTING_BOOKING'
          ),
        ]);

      setProducts(prodRes.products || []);
      setPromotions(promoRes.promotions || []);
      if (cfgRes.config) setSysConfig(cfgRes.config);
      setCurrentShift(shiftRes.shift);
      if (shiftRes.shift) {
        setClosingCash(Number(shiftRes.shift.system_cash_expected || 0));
      }
      setRentals(rntRes.rentals || []);
      setFittingTickets(ticketRes.tickets || []);

      // Cache to localStorage for Offline-First
      try {
        localStorage.setItem(LS_POS_PRODUCTS, JSON.stringify(prodRes.products || []));
        localStorage.setItem(LS_POS_PROMOS, JSON.stringify(promoRes.promotions || []));
      } catch {
        // ignore quota errors
      }
    } catch (err) {
      console.error('POS load failed, keeping cached catalog if available:', err);
    }
  }, [isOfflineMode]);

  useEffect(() => {
    loadLivePosData();
  }, [loadLivePosData]);

  // Listen to browser network changes optionally
  useEffect(() => {
    const goOffline = () => setIsOfflineMode(true);
    const goOnline = () => setIsOfflineMode(false);
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, []);

  const syncOfflineOrders = useCallback(
    async (queueSnapshot?: OfflineQueuedOrder[]) => {
      const targetQueue = queueSnapshot ?? offlineQueue;
      if (targetQueue.length === 0 || isOfflineMode) return;
      setSyncingOffline(true);
      setFeedback(null);
      try {
        const res = await apiFetch<{
          synced_count: number;
          message: string;
        }>('/api/orders/sync-offline', {
          method: 'POST',
          body: JSON.stringify({
            orders: targetQueue.map((q) => ({
              offline_code: q.offline_code,
              created_at: q.created_at,
              channel: 'POS_OFFLINE',
              payment_method: 'CASH',
              customer_id: q.customer_id,
              member_code: q.member_code,
              promotion_code: q.promotion_code,
              points_redeemed: q.points_redeemed,
              shift_id: currentShift?.id ?? q.shift_id ?? undefined,
              shipping_address: q.shipping_address,
              items: q.items,
            })),
          }),
        });
        persistOfflineQueue([]);
        setFeedback({ type: 'ok', text: res.message });
        await loadLivePosData();
      } catch (err) {
        setFeedback({
          type: 'err',
          text: `Đồng bộ đơn Offline thất bại: ${(err as Error).message}`,
        });
      } finally {
        setSyncingOffline(false);
      }
    },
    [offlineQueue, isOfflineMode, currentShift, loadLivePosData]
  );

  // Toggle Online / Offline + auto sync when returning Online
  const toggleOnlineOffline = async () => {
    const nextOffline = !isOfflineMode;
    setIsOfflineMode(nextOffline);
    if (nextOffline) {
      setPosMode('SALE');
      setPaymentMethod('CASH');
      setUseLoyaltyPoints(false);
      setFeedback({
        type: 'ok',
        text: 'Đã chuyển sang chế độ ngoại tuyến (Offline): sử dụng dữ liệu sản phẩm & khuyến mãi đã lưu bộ nhớ đệm; đơn tiền mặt sẽ lưu vào hàng đợi chờ đồng bộ.',
      });
    } else {
      setFeedback({
        type: 'ok',
        text: 'Đã khôi phục kết nối ONLINE.',
      });
      if (offlineQueue.length > 0) {
        // Trigger sync after switching online
        try {
          setSyncingOffline(true);
          const res = await apiFetch<{ message: string }>('/api/orders/sync-offline', {
            method: 'POST',
            body: JSON.stringify({
              orders: offlineQueue.map((q) => ({
                offline_code: q.offline_code,
                created_at: q.created_at,
                channel: 'POS_OFFLINE',
                payment_method: 'CASH',
                customer_id: q.customer_id,
                member_code: q.member_code,
                promotion_code: q.promotion_code,
                points_redeemed: q.points_redeemed,
                shift_id: currentShift?.id ?? q.shift_id ?? undefined,
                shipping_address: q.shipping_address,
                items: q.items,
              })),
            }),
          });
          persistOfflineQueue([]);
          setFeedback({ type: 'ok', text: res.message });
        } catch (err) {
          setFeedback({
            type: 'err',
            text: `Tự động đồng bộ đơn Offline chưa hoàn tất: ${(err as Error).message}`,
          });
        } finally {
          setSyncingOffline(false);
        }
      }
    }
  };

  // Shift operations
  const handleOpenShift = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await apiFetch<{ message: string; shift: PosShiftRecord }>(
        '/api/shifts/open',
        {
          method: 'POST',
          body: JSON.stringify({ opening_cash: Number(openingCash || 0) }),
        }
      );
      setCurrentShift(res.shift);
      setClosingCash(Number(res.shift.system_cash_expected || openingCash));
      setOpenShiftModal(false);
      setFeedback({ type: 'ok', text: res.message });
      await loadLivePosData();
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  };

  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentShift) return;
    setFeedback(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/shifts/close', {
        method: 'POST',
        body: JSON.stringify({
          shift_id: currentShift.id,
          closing_cash: Number(closingCash || 0),
        }),
      });
      setCurrentShift(null);
      setCloseShiftModal(false);
      setFeedback({ type: 'ok', text: res.message });
      await loadLivePosData();
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  };

  // Member lookup via GET /api/loyalty/lookup
  const lookupMember = async (qOverride?: string) => {
    const clean = (qOverride ?? memberQuery).trim();
    if (!clean) return;
    if (isOfflineMode) {
      setFeedback({
        type: 'err',
        text: 'Không thể tra cứu thành viên mới khi đang Offline.',
      });
      return;
    }
    setFeedback(null);
    try {
      const isCode = clean.toUpperCase().startsWith('LV-');
      const isPhone = /^0?\d{8,12}$/.test(clean);
      const param = isCode
        ? `member_code=${encodeURIComponent(clean.toUpperCase())}`
        : isPhone
        ? `phone=${encodeURIComponent(clean)}`
        : `q=${encodeURIComponent(clean)}`;

      const res = await apiFetch<{
        customer: { id: number; full_name: string; email: string; phone: string };
        loyalty: {
          member_code: string;
          points_balance: number;
          total_spent: number;
          tier: LoyaltyTier;
        } | null;
        profile: CustomerProfile | null;
      }>(`/api/loyalty/lookup?${param}`);

      const m: LookedUpMember = {
        id: res.customer.id,
        full_name: res.customer.full_name,
        email: res.customer.email,
        phone: res.customer.phone,
        member_code: res.loyalty?.member_code || null,
        points_balance: Number(res.loyalty?.points_balance || 0),
        total_spent: Number(res.loyalty?.total_spent || 0),
        tier: res.loyalty?.tier || null,
        profile: res.profile,
      };
      setLinkedMember(m);
      setWalkInName(m.full_name);
      setWalkInPhone(m.phone);
      setPointsToRedeem(0);
      setFeedback({
        type: 'ok',
        text: `Đã nhận diện khách ${m.full_name}${
          m.tier ? ` (${TIER_LABEL[m.tier].label}, ${m.points_balance} điểm)` : ''
        }.`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  };

  // Categories derived from loaded/cached products
  const categories = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of products) {
      if (p.category_slug && !map.has(p.category_slug)) {
        map.set(p.category_slug, p.category_name);
      }
    }
    return Array.from(map.entries()).map(([slug, name]) => ({ slug, name }));
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (posMode === 'SALE' && p.listing_type === 'RENT_ONLY') return false;
      if (posMode === 'RENTAL' && p.listing_type === 'SALE_ONLY') return false;
      if (selectedCategory !== 'ALL' && p.category_slug !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      const hitProduct =
        p.name.toLowerCase().includes(q) ||
        p.sku_prefix.toLowerCase().includes(q) ||
        (p.material || '').toLowerCase().includes(q);
      const hitVariant = p.variants.some(
        (v) =>
          v.sku.toLowerCase().includes(q) ||
          v.qr_token.toLowerCase().includes(q) ||
          v.color.toLowerCase().includes(q)
      );
      return hitProduct || hitVariant;
    });
  }, [products, posMode, selectedCategory, searchQuery]);

  // Quick QR/SKU add on Enter in product search
  const handleQuickSearchEnter = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const clean = searchQuery.trim().toUpperCase();
    if (!clean) return;
    for (const p of products) {
      const matched = p.variants.find(
        (v) =>
          v.sku.toUpperCase() === clean || v.qr_token.toUpperCase() === clean
      );
      if (matched) {
        e.preventDefault();
        if (matched.available_qty > 0) {
          addVariantToBill(p, matched);
          setSearchQuery('');
        } else {
          setFeedback({ type: 'err', text: `${matched.sku} đã hết hàng trong kho.` });
        }
        return;
      }
    }
  };

  const addVariantToBill = (product: Product, variant: ProductVariant) => {
    if (variant.available_qty <= 0) return;
    if (posMode === 'SALE' && product.listing_type === 'RENT_ONLY') {
      setFeedback({ type: 'err', text: `"${product.name}" chỉ áp dụng Cho Thuê.` });
      return;
    }
    if (posMode === 'RENTAL' && product.listing_type === 'SALE_ONLY') {
      setFeedback({ type: 'err', text: `"${product.name}" chỉ áp dụng Mua hàng, không cho thuê.` });
      return;
    }

    setBillItems((prev) => {
      const existing = prev.find((i) => i.variant.id === variant.id);
      if (existing) {
        return prev.map((i) =>
          i.variant.id === variant.id
            ? { ...i, quantity: Math.min(variant.available_qty, i.quantity + 1) }
            : i
        );
      }
      return [...prev, { product, variant, quantity: 1 }];
    });
  };

  const updateBillQty = (variantId: number, qty: number) => {
    if (qty <= 0) {
      setBillItems((prev) => prev.filter((i) => i.variant.id !== variantId));
      return;
    }
    setBillItems((prev) =>
      prev.map((i) =>
        i.variant.id === variantId
          ? { ...i, quantity: Math.min(i.variant.available_qty, qty) }
          : i
      )
    );
  };

  const rentalDays = useMemo(() => {
    const s = new Date(startDate).getTime();
    const e = new Date(endDate).getTime();
    if (Number.isNaN(s) || Number.isNaN(e) || e < s) return 1;
    return Math.max(1, Math.round((e - s) / 86400000));
  }, [startDate, endDate]);

  const subtotal = useMemo(() => {
    return billItems.reduce((sum, item) => {
      const unit =
        posMode === 'SALE'
          ? Number(item.product.base_price)
          : Number(item.product.rental_price_per_day) * rentalDays;
      return sum + unit * item.quantity;
    }, 0);
  }, [billItems, posMode, rentalDays]);

  const rawDeposit = useMemo(() => {
    if (posMode !== 'RENTAL') return 0;
    return billItems.reduce(
      (sum, item) => sum + Number(item.product.deposit_amount) * item.quantity,
      0
    );
  }, [billItems, posMode]);

  const isGoldMember = linkedMember?.tier === 'GOLD';
  const effectiveDeposit = isGoldMember ? 0 : rawDeposit;

  // Promo calculation preview from cached/live promotions
  const appliedPromoObj = useMemo(() => {
    if (!selectedPromoCode) return null;
    const p = promotions.find((x) => x.code === selectedPromoCode);
    if (!p) return null;
    if (p.applicable_to !== 'ALL' && p.applicable_to !== posMode) return null;
    if (subtotal < Number(p.min_order_amount || 0)) return null;
    return p;
  }, [promotions, selectedPromoCode, posMode, subtotal]);

  const promoDiscount = useMemo(() => {
    if (!appliedPromoObj) return 0;
    if (appliedPromoObj.discount_type === 'PERCENT') {
      return Math.round((subtotal * Number(appliedPromoObj.discount_value)) / 100);
    }
    return Math.min(subtotal, Number(appliedPromoObj.discount_value));
  }, [appliedPromoObj, subtotal]);

  const afterPromo = Math.max(0, subtotal - promoDiscount);
  const maxRedeemPoints = useMemo(() => {
    if (!linkedMember || isOfflineMode) return 0;
    const pointVal = Number(sysConfig.loyalty_point_value_vnd || 500);
    return Math.min(
      Number(linkedMember.points_balance || 0),
      Math.floor(afterPromo / Math.max(1, pointVal))
    );
  }, [linkedMember, isOfflineMode, sysConfig, afterPromo]);

  const activeRedeemPoints =
    useLoyaltyPoints && !isOfflineMode
      ? Math.min(Math.max(0, pointsToRedeem || maxRedeemPoints), maxRedeemPoints)
      : 0;
  const pointsDiscountVnd =
    activeRedeemPoints * Number(sysConfig.loyalty_point_value_vnd || 500);

  const finalTotal = Math.max(0, afterPromo - pointsDiscountVnd);

  // Checkout submit handler (handles Online SALE, Online RENTAL, and Offline CASH queue)
  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (billItems.length === 0) return;
    setFeedback(null);

    // Offline CASH queue handling
    if (isOfflineMode) {
      if (posMode !== 'SALE') {
        setFeedback({
          type: 'err',
          text: 'Chế độ ngoại tuyến chỉ hỗ trợ thanh toán tiền mặt cho đơn mua hàng tại quầy.',
        });
        return;
      }
      const offlineCode = `LV-OFF-${Date.now().toString().slice(-8)}`;
      const queuedItem: OfflineQueuedOrder = {
        offline_code: offlineCode,
        created_at: new Date().toISOString(),
        channel: 'POS_OFFLINE',
        payment_method: 'CASH',
        customer_id: linkedMember?.id ?? null,
        member_code: linkedMember?.member_code || undefined,
        promotion_code: appliedPromoObj?.code || undefined,
        points_redeemed: 0,
        shift_id: currentShift?.id ?? null,
        shipping_address: 'Bán trực tiếp tại quầy Lạc Việt (Offline)',
        items: billItems.map((i) => ({
          variant_id: i.variant.id,
          quantity: i.quantity,
        })),
        summary_lines: billItems.map((i) => ({
          label: `${i.product.name} (${i.variant.color}/${i.variant.size})`,
          quantity: i.quantity,
          subtotal: Number(i.product.base_price) * i.quantity,
        })),
        total_amount: afterPromo,
      };

      const nextQueue = [queuedItem, ...offlineQueue];
      persistOfflineQueue(nextQueue);

      // Update local cached available_qty visually so staff don't oversell offline
      setProducts((prev) => {
        const updated = prev.map((p) => ({
          ...p,
          variants: p.variants.map((v) => {
            const sold = billItems.find((b) => b.variant.id === v.id);
            return sold
              ? { ...v, available_qty: Math.max(0, v.available_qty - sold.quantity) }
              : v;
          }),
        }));
        try {
          localStorage.setItem(LS_POS_PRODUCTS, JSON.stringify(updated));
        } catch {
          // ignore
        }
        return updated;
      });

      setReceipt({
        kind: 'OFFLINE_QUEUED',
        code: offlineCode,
        created_at: queuedItem.created_at,
        customer_name: linkedMember?.full_name || walkInName || 'Khách lẻ tại quầy',
        customer_phone: linkedMember?.phone || walkInPhone || '—',
        payment_method: 'CASH (Chờ đồng bộ Offline)',
        promo_code: appliedPromoObj?.code || null,
        discount_amount: promoDiscount,
        points_redeemed: 0,
        total_amount: afterPromo,
        lines: billItems.map((i) => ({
          name: `${i.product.name} (${i.variant.color} - ${i.variant.size})`,
          qty: i.quantity,
          price: Number(i.product.base_price) * i.quantity,
        })),
      });

      setBillItems([]);
      setSelectedPromoCode('');
      setFeedback({
        type: 'ok',
        text: `Đã lưu đơn tiền mặt ${offlineCode} vào hàng đợi ngoại tuyến (${nextQueue.length} đơn chờ đồng bộ).`,
      });
      return;
    }

    // Require open shift before accepting CASH
    if (paymentMethod === 'CASH' && !currentShift) {
      setOpenShiftModal(true);
      setFeedback({
        type: 'err',
        text: 'Vui lòng Mở Ca Làm Việc (nhập tiền mặt đầu ca) trước khi thu tiền mặt tại quầy!',
      });
      return;
    }

    setCheckoutBusy(true);
    try {
      if (posMode === 'SALE') {
        const res = await apiFetch<{
          order_code: string;
          total_amount: number;
          earned_points: number;
          discount_amount?: number;
        }>('/api/orders', {
          method: 'POST',
          body: JSON.stringify({
            channel: 'POS_OFFLINE',
            payment_method: paymentMethod,
            customer_id: linkedMember?.id ?? null,
            member_code: linkedMember?.member_code || undefined,
            shift_id: currentShift?.id ?? null,
            promotion_code: appliedPromoObj?.code || undefined,
            points_redeemed: activeRedeemPoints,
            shipping_address: 'Bán trực tiếp tại quầy POS Lạc Việt',
            items: billItems.map((i) => ({
              variant_id: i.variant.id,
              quantity: i.quantity,
            })),
          }),
        });

        setReceipt({
          kind: 'SALE',
          code: res.order_code,
          created_at: new Date().toISOString(),
          customer_name: linkedMember?.full_name || walkInName || 'Khách lẻ tại quầy',
          customer_phone: linkedMember?.phone || walkInPhone || '—',
          payment_method: paymentMethod === 'CASH' ? 'Tiền mặt (CASH)' : 'Chuyển khoản QR',
          promo_code: appliedPromoObj?.code || null,
          discount_amount: promoDiscount,
          points_redeemed: activeRedeemPoints,
          total_amount: Number(res.total_amount),
          earned_points: res.earned_points,
          lines: billItems.map((i) => ({
            name: `${i.product.name} (${i.variant.color} - ${i.variant.size})`,
            qty: i.quantity,
            price: Number(i.product.base_price) * i.quantity,
          })),
        });

        setFeedback({
          type: 'ok',
          text: `Đã xuất hóa đơn ${res.order_code} (${formatVnd(res.total_amount)}).`,
        });
      } else {
        const cleanName = (linkedMember?.full_name || walkInName).trim();
        const cleanPhone = (linkedMember?.phone || walkInPhone).trim();
        if (!cleanName || !cleanPhone) {
          setFeedback({
            type: 'err',
            text: 'Vui lòng tra cứu thẻ thành viên hoặc nhập Tên & SĐT khách thuê.',
          });
          setCheckoutBusy(false);
          return;
        }

        const res = await apiFetch<{
          rental_code: string;
          total_rental_fee: number;
          total_deposit: number;
          deposit_waived: boolean;
        }>('/api/rentals', {
          method: 'POST',
          body: JSON.stringify({
            channel: 'POS_OFFLINE',
            customer_id: linkedMember?.id ?? null,
            member_code: linkedMember?.member_code || undefined,
            customer_name: cleanName,
            customer_phone: cleanPhone,
            start_date: startDate,
            end_date: endDate,
            promotion_code: appliedPromoObj?.code || undefined,
            points_redeemed: activeRedeemPoints,
            delivery_type: 'STORE_PICKUP',
            shipping_address: 'Nhận trực tiếp tại quầy POS Lạc Việt',
            items: billItems.map((i) => ({
              variant_id: i.variant.id,
              quantity: i.quantity,
            })),
          }),
        });

        setReceipt({
          kind: 'RENTAL',
          code: res.rental_code,
          created_at: new Date().toISOString(),
          customer_name: cleanName,
          customer_phone: cleanPhone,
          payment_method: paymentMethod === 'CASH' ? 'Tiền mặt (CASH)' : 'Chuyển khoản QR',
          promo_code: appliedPromoObj?.code || null,
          discount_amount: promoDiscount,
          points_redeemed: activeRedeemPoints,
          total_amount: Number(res.total_rental_fee),
          deposit_amount: Number(res.total_deposit),
          deposit_waived: res.deposit_waived,
          rental_period: `${formatDateOnly(startDate)} → ${formatDateOnly(endDate)} (${rentalDays} ngày)`,
          lines: billItems.map((i) => ({
            name: `${i.product.name} (${i.variant.color} - ${i.variant.size})`,
            qty: i.quantity,
            price: Number(i.product.rental_price_per_day) * rentalDays * i.quantity,
          })),
        });

        setFeedback({
          type: 'ok',
          text: `Đã lập phiếu thuê ${res.rental_code}. Phí thuê: ${formatVnd(
            res.total_rental_fee
          )} • Cọc: ${
            res.deposit_waived ? '0đ (Miễn cọc hạng Vàng)' : formatVnd(res.total_deposit)
          }.`,
        });
      }

      setBillItems([]);
      setSelectedPromoCode('');
      setUseLoyaltyPoints(false);
      setPointsToRedeem(0);
      await loadLivePosData();
      if (linkedMember?.phone) {
        lookupMember(linkedMember.phone).catch(() => {});
      }
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    } finally {
      setCheckoutBusy(false);
    }
  };

  // Rental Return handler
  const handleReturnRental = async (r: RentalRecord) => {
    setFeedback(null);
    const todayStr = new Date().toISOString().slice(0, 10);
    const lateDays = Math.max(
      0,
      Math.round(
        (new Date(todayStr).getTime() - new Date(r.end_date.slice(0, 10)).getTime()) /
          86400000
      )
    );
    const autoPenalty = lateDays * Number(sysConfig.rental_late_penalty_per_day || 50000);
    const rawOverride = returnPenaltyOverride[r.id];
    const finalPenalty =
      rawOverride !== undefined && rawOverride.trim() !== ''
        ? Math.max(0, Number(rawOverride))
        : autoPenalty;

    try {
      const res = await apiFetch<{ message: string }>(`/api/rentals/${r.id}/return`, {
        method: 'PATCH',
        body: JSON.stringify({
          penalty_fee: finalPenalty,
          condition_note:
            returnNoteInput[r.id]?.trim() || 'Đã kiểm tra nhận lại tại quầy POS',
          actual_return_date: todayStr,
        }),
      });
      setFeedback({ type: 'ok', text: res.message });
      await loadLivePosData();
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  };

  // Fitting tickets actions
  const handleMarkFittingTried = async (ticket: CsTicketRecord) => {
    setFeedback(null);
    try {
      await apiFetch(`/api/cs/tickets/${ticket.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: 'RESOLVED',
          assign_to_me: true,
          notes: `${ticket.notes || ''}\n[POS]: Khách đã thử đồ xong tại cửa hàng.`,
        }),
      });
      setFeedback({
        type: 'ok',
        text: `Đã xác nhận khách thử đồ xong cho phiếu ${ticket.ticket_code}.`,
      });
      await loadLivePosData();
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  };

  const handleFittingToCheckout = async (ticket: CsTicketRecord) => {
    setWalkInName(ticket.customer_name);
    setWalkInPhone(ticket.customer_phone);
    setMemberQuery(ticket.customer_phone);
    if (ticket.reference_code) {
      setSearchQuery(ticket.reference_code);
    }
    setActiveTab('checkout');
    try {
      await apiFetch(`/api/cs/tickets/${ticket.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: 'IN_PROGRESS',
          assign_to_me: true,
        }),
      });
      if (!isOfflineMode) {
        lookupMember(ticket.customer_phone).catch(() => {});
      }
      await loadLivePosData();
    } catch {
      // non-blocking
    }
    setFeedback({
      type: 'ok',
      text: `Đã chuyển thông tin khách ${ticket.customer_name} (${ticket.customer_phone}) sang quầy chốt đơn.`,
    });
  };

  const activeReturnRentals = useMemo(() => {
    const q = returnSearch.trim().toLowerCase();
    return rentals.filter((r) => {
      if (!['ACTIVE', 'OVERDUE', 'BOOKED', 'SHIPPING'].includes(r.status)) return false;
      if (!q) return true;
      return (
        r.rental_code.toLowerCase().includes(q) ||
        r.customer_name.toLowerCase().includes(q) ||
        r.customer_phone.toLowerCase().includes(q)
      );
    });
  }, [rentals, returnSearch]);

  const visibleFittings = useMemo(() => {
    return fittingTickets.filter((t) =>
      showResolvedFittings ? true : t.status !== 'RESOLVED'
    );
  }, [fittingTickets, showResolvedFittings]);

  const shiftVariance = currentShift
    ? Number(closingCash || 0) - Number(currentShift.system_cash_expected || 0)
    : 0;

  return (
    <RoleGate
      allowedRoles={['SALES_STAFF', 'SHOP_MANAGER', 'ADMIN']}
      pageTitle="Thu Ngân POS Cửa Hàng Lạc Việt"
      pageSubtitle="Vui lòng đăng nhập bằng tài khoản Thu ngân hoặc Quản lý cửa hàng."
    >
      <div className="space-y-5">
        {/* Top POS Command Bar: Title, Shift Status & Online/Offline Switch */}
        <div className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-serif text-2xl font-bold text-lac-crimson">
                Quầy Thu Ngân POS &amp; Cho Thuê
              </h1>
              <p className="text-xs text-stone-500">
                Bán hàng &amp; cho thuê tại quầy, tra cứu thẻ thành viên, nhận trả đồ và đồng bộ ngoại tuyến.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Online/Offline Network Switch */}
              <button
                type="button"
                role="switch"
                aria-checked={!isOfflineMode}
                onClick={toggleOnlineOffline}
                className={`inline-flex items-center gap-2 rounded-2xl border px-3.5 py-2 text-xs font-bold transition ${
                  isOfflineMode
                    ? 'border-amber-400 bg-amber-100 text-amber-950 shadow-sm'
                    : 'border-emerald-300 bg-emerald-50 text-emerald-900'
                }`}
              >
                {isOfflineMode ? (
                  <>
                    <WifiOff className="h-4 w-4 text-amber-700" />
                    <span>Offline Mode</span>
                  </>
                ) : (
                  <>
                    <Wifi className="h-4 w-4 text-emerald-700" />
                    <span>Online</span>
                  </>
                )}
                <span
                  className={`inline-block h-2.5 w-2.5 rounded-full ${
                    isOfflineMode ? 'bg-amber-600' : 'bg-emerald-600'
                  }`}
                />
              </button>

              {offlineQueue.length > 0 && (
                <button
                  type="button"
                  disabled={isOfflineMode || syncingOffline}
                  onClick={() => syncOfflineOrders()}
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white shadow hover:bg-amber-700 disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${syncingOffline ? 'animate-spin' : ''}`}
                  />
                  <span>
                    {syncingOffline
                      ? 'Đang đồng bộ...'
                      : `Đồng bộ ngay (${offlineQueue.length} đơn Offline)`}
                  </span>
                </button>
              )}

              {/* Shift Control */}
              {currentShift ? (
                <button
                  type="button"
                  onClick={() => setCloseShiftModal(true)}
                  className="inline-flex items-center gap-2 rounded-2xl border border-lac-crimson bg-lac-sand px-3.5 py-2 text-xs font-bold text-lac-crimson hover:bg-lac-crimson hover:text-white"
                >
                  <Clock className="h-4 w-4" />
                  <span>
                    Ca #{currentShift.id} • KT: {formatVnd(currentShift.system_cash_expected)}
                  </span>
                  <span className="rounded-lg bg-lac-crimson px-2 py-0.5 text-[10px] text-white">
                    Chốt ca cuối ngày
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setOpenShiftModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-lac-crimson px-4 py-2 text-xs font-bold text-white shadow hover:bg-lac-terracotta"
                >
                  <Lock className="h-3.5 w-3.5" />
                  Mở ca làm việc (Bắt buộc thu Tiền mặt)
                </button>
              )}
            </div>
          </div>

          {!currentShift && !isOfflineMode && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs text-amber-950">
              <span className="flex items-center gap-2 font-medium">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
                Bạn chưa mở ca làm việc hôm nay. Cần khai báo tiền mặt đầu ca trước khi thu Tiền mặt (CASH).
              </span>
              <button
                type="button"
                onClick={() => setOpenShiftModal(true)}
                className="font-bold text-lac-crimson underline"
              >
                Nhập tiền đầu ca ngay →
              </button>
            </div>
          )}
        </div>

        {/* Member Lookup Bar (GET /api/loyalty/lookup) */}
        <div className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="flex flex-1 items-center gap-2">
              <div className="relative flex-1">
                <QrCode className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-lac-crimson" />
                <input
                  value={memberQuery}
                  onChange={(e) => setMemberQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      lookupMember();
                    }
                  }}
                  placeholder="Tra cứu Thành viên: Nhập SĐT, Mã thẻ LV-... hoặc Tên"
                  className="input-lac pl-9 text-xs"
                />
              </div>
              <button
                type="button"
                onClick={() => lookupMember()}
                className="btn-primary px-4 py-2.5 text-xs"
              >
                Tra cứu thẻ
              </button>
            </div>

            {linkedMember && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2 text-xs">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <UserCheck className="h-4 w-4 text-emerald-700" />
                    <strong className="text-lac-ink">{linkedMember.full_name}</strong>
                    <span className="font-mono text-stone-600">
                      ({linkedMember.member_code || linkedMember.phone})
                    </span>
                    {linkedMember.tier && (
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                          TIER_LABEL[linkedMember.tier].badgeClass
                        }`}
                      >
                        {TIER_LABEL[linkedMember.tier].label}
                      </span>
                    )}
                    {linkedMember.tier === 'GOLD' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-lac-gold px-2.5 py-0.5 text-[10px] font-extrabold text-lac-ink shadow-sm">
                        <Award className="h-3 w-3" />
                        Miễn cọc tiền mặt
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-3 text-[11px] text-stone-600">
                    <span>
                      Điểm: <strong className="text-lac-crimson">{linkedMember.points_balance}</strong>
                    </span>
                    {linkedMember.profile?.preferred_size && (
                      <span>
                        Size chuẩn: <strong>{linkedMember.profile.preferred_size}</strong>
                      </span>
                    )}
                    {linkedMember.profile?.height_cm && (
                      <span>
                        {linkedMember.profile.height_cm}cm / {linkedMember.profile.weight_kg}kg
                      </span>
                    )}
                    {linkedMember.profile?.body_shape && (
                      <span>{BODY_SHAPE_LABEL[linkedMember.profile.body_shape]}</span>
                    )}
                    {linkedMember.profile?.skin_undertone && (
                      <span>{UNDERTONE_LABEL[linkedMember.profile.skin_undertone]}</span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setLinkedMember(null);
                    setUseLoyaltyPoints(false);
                    setPointsToRedeem(0);
                  }}
                  className="rounded-lg p-1 text-stone-500 hover:bg-white hover:text-red-600"
                  title="Bỏ liên kết khách hàng"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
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
            <span>{feedback.text}</span>
          </div>
        )}

        {/* 3 Operational Tabs */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('checkout')}
            className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-bold transition ${
              activeTab === 'checkout'
                ? 'bg-lac-crimson text-white shadow-sm'
                : 'border border-stone-200 bg-white text-lac-ink hover:bg-lac-sand/70'
            }`}
          >
            <ShoppingBag className="h-4 w-4" />
            1. Bán &amp; Cho thuê tại quầy
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('returns')}
            className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-bold transition ${
              activeTab === 'returns'
                ? 'bg-lac-crimson text-white shadow-sm'
                : 'border border-stone-200 bg-white text-lac-ink hover:bg-lac-sand/70'
            }`}
          >
            <RotateCcw className="h-4 w-4" />
            2. Nhận trả đồ thuê ({activeReturnRentals.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('fittings')}
            className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-bold transition ${
              activeTab === 'fittings'
                ? 'bg-lac-crimson text-white shadow-sm'
                : 'border border-stone-200 bg-white text-lac-ink hover:bg-lac-sand/70'
            }`}
          >
            <CalendarClock className="h-4 w-4" />
            3. Khách hẹn thử đồ ({fittingTickets.filter((t) => t.status !== 'RESOLVED').length})
          </button>
        </div>

        {/* TAB 1: Product Grid + POS Invoice */}
        {activeTab === 'checkout' && (
          <div className="grid gap-6 xl:grid-cols-12">
            {/* Left: Product Grid */}
            <div className="space-y-4 xl:col-span-7">
              <div className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {/* Sale vs Rental Mode Switch */}
                  <div className="inline-flex rounded-xl border border-stone-200 bg-lac-cream p-1">
                    <button
                      type="button"
                      onClick={() => {
                        setPosMode('SALE');
                        setBillItems([]);
                      }}
                      className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                        posMode === 'SALE'
                          ? 'bg-lac-crimson text-white shadow-sm'
                          : 'text-stone-600'
                      }`}
                    >
                      Mua hàng
                    </button>
                    <button
                      type="button"
                      disabled={isOfflineMode}
                      onClick={() => {
                        setPosMode('RENTAL');
                        setBillItems([]);
                      }}
                      className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition disabled:opacity-40 ${
                        posMode === 'RENTAL'
                          ? 'bg-amber-700 text-white shadow-sm'
                          : 'text-stone-600'
                      }`}
                    >
                      Thuê theo ngày
                    </button>
                  </div>

                  {/* Quick SKU / Name Search */}
                  <div className="relative min-w-[220px] flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                    <input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onKeyDown={handleQuickSearchEnter}
                      placeholder="Tìm tên, SKU hoặc quét QR (Enter để thêm nhanh)..."
                      className="input-lac pl-9 text-xs"
                    />
                  </div>
                </div>

                {/* Category Filter Pills */}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedCategory('ALL')}
                    className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                      selectedCategory === 'ALL'
                        ? 'bg-lac-ink text-white'
                        : 'bg-lac-sand/60 text-lac-ink hover:bg-lac-sand'
                    }`}
                  >
                    Tất cả danh mục
                  </button>
                  {categories.map((cat) => (
                    <button
                      key={cat.slug}
                      type="button"
                      onClick={() => setSelectedCategory(cat.slug)}
                      className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                        selectedCategory === cat.slug
                          ? 'bg-lac-ink text-white'
                          : 'bg-lac-sand/60 text-lac-ink hover:bg-lac-sand'
                      }`}
                    >
                      {cat.name}
                    </button>
                  ))}
                </div>
              </div>

              {/* Products Grid */}
              <div className="grid gap-3 sm:grid-cols-2">
                {filteredProducts.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-col justify-between rounded-2xl border border-stone-200 bg-white p-3.5 shadow-sm transition hover:border-lac-gold"
                  >
                    <div className="flex gap-3">
                      <div className="h-16 w-14 shrink-0 overflow-hidden rounded-xl border border-stone-100 bg-lac-sand">
                        {p.image_url ? (
                          <img
                            src={p.image_url}
                            alt={p.name}
                            className="h-full w-full object-cover"
                          />
                        ) : null}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-bold text-lac-ink">
                          {p.name}
                        </div>
                        <div className="text-[11px] text-stone-500">
                          {p.sku_prefix} • Tồn sẵn: <strong>{p.total_available}</strong>
                        </div>
                        <div className="mt-1 text-xs font-bold text-lac-crimson">
                          {posMode === 'SALE'
                            ? formatVnd(p.base_price)
                            : `${formatVnd(p.rental_price_per_day)}/ngày (Cọc ${formatVnd(
                                p.deposit_amount
                              )})`}
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5 border-t border-stone-100 pt-2.5">
                      {p.variants.map((v) => {
                        const outOfStock = v.available_qty <= 0;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            disabled={outOfStock}
                            onClick={() => addVariantToBill(p, v)}
                            title={`${v.sku} • Sẵn: ${v.available_qty}`}
                            className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                              outOfStock
                                ? 'cursor-not-allowed border-stone-200 bg-stone-100 text-stone-400 line-through'
                                : 'border-stone-200 bg-lac-cream text-lac-ink hover:border-lac-crimson hover:bg-lac-crimson hover:text-white'
                            }`}
                          >
                            {v.color} {v.size}{' '}
                            <span className="opacity-75">({v.available_qty})</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Right: POS Bill & Payment */}
            <form
              onSubmit={handleCheckout}
              className="card-lac h-fit space-y-4 border-lac-gold/40 p-5 xl:sticky xl:top-20 xl:col-span-5"
            >
              <div className="flex items-center justify-between border-b border-stone-200 pb-3">
                <h2 className="font-serif text-lg font-bold text-lac-crimson">
                  {posMode === 'SALE'
                    ? 'Hóa Đơn Bán Hàng POS'
                    : 'Hợp Đồng Cho Thuê Tại Quầy'}
                </h2>
                {billItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setBillItems([])}
                    className="text-xs font-semibold text-stone-500 hover:text-red-600"
                  >
                    Xóa giỏ
                  </button>
                )}
              </div>

              {posMode === 'RENTAL' && (
                <div className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/60 p-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="label-lac">Ngày nhận</label>
                      <input
                        type="date"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="input-lac text-xs"
                      />
                    </div>
                    <div>
                      <label className="label-lac">Ngày trả</label>
                      <input
                        type="date"
                        min={startDate}
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        className="input-lac text-xs"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      required
                      value={walkInName}
                      onChange={(e) => setWalkInName(e.target.value)}
                      placeholder="Họ tên khách thuê *"
                      className="input-lac text-xs"
                    />
                    <input
                      required
                      value={walkInPhone}
                      onChange={(e) => setWalkInPhone(e.target.value)}
                      placeholder="SĐT khách thuê *"
                      className="input-lac text-xs"
                    />
                  </div>
                  <div className="text-[11px] font-semibold text-amber-900">
                    Số ngày thuê: {rentalDays} ngày
                    {isGoldMember && ' • Đặc quyền GOLD: Miễn 100% tiền cọc!'}
                  </div>
                </div>
              )}

              {/* Bill Line Items */}
              <div className="max-h-60 space-y-2 overflow-y-auto">
                {billItems.length === 0 ? (
                  <p className="rounded-xl bg-lac-cream py-6 text-center text-xs text-stone-500">
                    Bấm chọn size ở danh sách bên trái hoặc quét mã QR/SKU để thêm vào hóa đơn.
                  </p>
                ) : (
                  billItems.map((it) => {
                    const linePrice =
                      posMode === 'SALE'
                        ? Number(it.product.base_price) * it.quantity
                        : Number(it.product.rental_price_per_day) *
                          rentalDays *
                          it.quantity;
                    return (
                      <div
                        key={it.variant.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 bg-lac-cream/60 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-bold text-lac-ink">
                            {it.product.name}
                          </div>
                          <div className="text-[11px] text-stone-500">
                            {it.variant.color} • Size {it.variant.size} •{' '}
                            {formatVnd(linePrice)}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={1}
                            max={it.variant.available_qty}
                            value={it.quantity}
                            onChange={(e) =>
                              updateBillQty(it.variant.id, Number(e.target.value))
                            }
                            className="w-12 rounded-lg border border-stone-300 px-1.5 py-1 text-center text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => updateBillQty(it.variant.id, 0)}
                            className="p-1 text-stone-400 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Holiday Promotion Selector */}
              <div className="space-y-2 border-t border-stone-200 pt-3">
                <label className="flex items-center gap-1.5 text-xs font-bold text-lac-crimson">
                  <Tag className="h-3.5 w-3.5 text-lac-gold" />
                  Mã ưu đãi ngày lễ
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {promotions.map((p) => (
                    <button
                      key={p.code}
                      type="button"
                      onClick={() =>
                        setSelectedPromoCode((prev) => (prev === p.code ? '' : p.code))
                      }
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                        selectedPromoCode === p.code
                          ? 'border-lac-crimson bg-lac-crimson text-white'
                          : 'border-stone-200 bg-white text-lac-ink hover:border-lac-gold'
                      }`}
                    >
                      {p.code} (
                      {p.discount_type === 'PERCENT'
                        ? `-${Number(p.discount_value)}%`
                        : `-${formatVnd(p.discount_value)}`}
                      )
                    </button>
                  ))}
                </div>
              </div>

              {/* Redeem Loyalty Points */}
              {linkedMember && !isOfflineMode && (
                <div className="rounded-xl border border-stone-200 bg-lac-cream/50 p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 font-bold text-lac-ink">
                      <Coins className="h-4 w-4 text-lac-gold" />
                      Trừ điểm tích lũy ({linkedMember.points_balance} điểm khả dụng)
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={useLoyaltyPoints}
                      disabled={maxRedeemPoints === 0}
                      onClick={() => {
                        setUseLoyaltyPoints((prev) => {
                          const next = !prev;
                          if (next) setPointsToRedeem(maxRedeemPoints);
                          return next;
                        });
                      }}
                      className={`relative inline-flex h-5 w-10 rounded-full transition disabled:opacity-40 ${
                        useLoyaltyPoints ? 'bg-lac-crimson' : 'bg-stone-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 translate-y-0.5 rounded-full bg-white transition ${
                          useLoyaltyPoints ? 'translate-x-5' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                  </div>
                  {useLoyaltyPoints && maxRedeemPoints > 0 && (
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <input
                        type="range"
                        min={0}
                        max={maxRedeemPoints}
                        value={activeRedeemPoints}
                        onChange={(e) => setPointsToRedeem(Number(e.target.value))}
                        className="flex-1 accent-lac-crimson"
                      />
                      <span className="font-bold text-emerald-700">
                        {activeRedeemPoints} điểm (-{formatVnd(pointsDiscountVnd)})
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Payment Method */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPaymentMethod('CASH')}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-bold transition ${
                    paymentMethod === 'CASH'
                      ? 'border-lac-crimson bg-lac-crimson text-white'
                      : 'border-stone-200 bg-white text-stone-700'
                  }`}
                >
                  <Coins className="h-4 w-4" />
                  Tiền mặt
                </button>
                <button
                  type="button"
                  disabled={isOfflineMode}
                  onClick={() => setPaymentMethod('QR_TRANSFER')}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-bold transition disabled:opacity-40 ${
                    paymentMethod === 'QR_TRANSFER'
                      ? 'border-lac-crimson bg-lac-crimson text-white'
                      : 'border-stone-200 bg-white text-stone-700'
                  }`}
                >
                  <CreditCard className="h-4 w-4" />
                  Chuyển khoản QR
                </button>
              </div>

              {/* Totals */}
              <div className="space-y-1.5 border-t border-stone-200 pt-3 text-xs">
                <div className="flex justify-between text-stone-600">
                  <span>Tạm tính:</span>
                  <span>{formatVnd(subtotal)}</span>
                </div>
                {promoDiscount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Ưu đãi {appliedPromoObj?.code}:</span>
                    <span>-{formatVnd(promoDiscount)}</span>
                  </div>
                )}
                {pointsDiscountVnd > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Đổi {activeRedeemPoints} điểm:</span>
                    <span>-{formatVnd(pointsDiscountVnd)}</span>
                  </div>
                )}
                {posMode === 'RENTAL' && (
                  <div className="flex justify-between text-stone-600">
                    <span>Tiền cọc thế chấp:</span>
                    {isGoldMember ? (
                      <strong className="text-emerald-700">0đ (Miễn cọc GOLD)</strong>
                    ) : (
                      <strong>{formatVnd(effectiveDeposit)}</strong>
                    )}
                  </div>
                )}
                <div className="flex items-baseline justify-between border-t border-stone-200 pt-2">
                  <span className="font-serif text-base font-bold text-lac-ink">
                    {posMode === 'RENTAL' ? 'Tổng thu (Phí + Cọc):' : 'Thành tiền:'}
                  </span>
                  <span className="font-serif text-xl font-bold text-lac-crimson">
                    {formatVnd(finalTotal + effectiveDeposit)}
                  </span>
                </div>
              </div>

              <button
                type="submit"
                disabled={billItems.length === 0 || checkoutBusy}
                className="btn-primary w-full py-3.5 text-sm disabled:opacity-50"
              >
                {checkoutBusy
                  ? 'Đang xử lý...'
                  : isOfflineMode
                  ? 'Lưu đơn Offline vào hàng đợi'
                  : posMode === 'SALE'
                  ? 'Thanh toán & In hóa đơn'
                  : 'Tạo phiếu thuê & Thu tiền'}
              </button>
            </form>
          </div>
        )}

        {/* TAB 2: Rental Returns */}
        {activeTab === 'returns' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-stone-200 bg-white p-4">
              <div>
                <h2 className="font-serif text-lg font-bold text-lac-crimson">
                  Nhận Trả Trang Phục Thuê &amp; Hoàn Tiền Cọc
                </h2>
                <p className="text-xs text-stone-500">
                  Mức phạt trễ hạn cấu hình hệ thống:{' '}
                  <strong>{formatVnd(sysConfig.rental_late_penalty_per_day)}/ngày</strong>. Khi nhận trả, trang phục tự động chuyển sang hàng chờ giặt hấp.
                </p>
              </div>
              <input
                value={returnSearch}
                onChange={(e) => setReturnSearch(e.target.value)}
                placeholder="Tìm mã phiếu thuê, tên hoặc SĐT khách..."
                className="input-lac max-w-xs text-xs"
              />
            </div>

            {activeReturnRentals.length === 0 ? (
              <div className="card-lac p-10 text-center text-sm text-stone-500">
                Hiện không có hợp đồng thuê nào đang chờ trả.
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {activeReturnRentals.map((r) => {
                  const todayMs = new Date(new Date().toISOString().slice(0, 10)).getTime();
                  const endMs = new Date(r.end_date.slice(0, 10)).getTime();
                  const lateDays = Math.max(0, Math.round((todayMs - endMs) / 86400000));
                  const autoPenalty =
                    lateDays * Number(sysConfig.rental_late_penalty_per_day || 50000);

                  return (
                    <div key={r.id} className="card-lac space-y-3 p-5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm font-bold text-lac-crimson">
                              {r.rental_code}
                            </span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                lateDays > 0 || r.status === 'OVERDUE'
                                  ? 'bg-red-100 text-red-800'
                                  : 'bg-amber-100 text-amber-900'
                              }`}
                            >
                              {lateDays > 0
                                ? `Trễ ${lateDays} ngày`
                                : RENTAL_STATUS_LABEL[r.status] || r.status}
                            </span>
                          </div>
                          <div className="mt-1 text-xs font-semibold text-lac-ink">
                            {r.customer_name} • {r.customer_phone}
                          </div>
                          <div className="text-[11px] text-stone-500">
                            Thuê: {formatDateOnly(r.start_date)} → Hạn trả:{' '}
                            <strong>{formatDateOnly(r.end_date)}</strong>
                          </div>
                        </div>
                        <div className="text-right text-xs">
                          <div>Phí thuê: {formatVnd(r.total_rental_fee)}</div>
                          <div className="font-bold text-lac-crimson">
                            Cọc đang giữ: {formatVnd(r.total_deposit)}
                          </div>
                        </div>
                      </div>

                      <div className="rounded-xl bg-lac-cream/70 p-2.5 text-xs">
                        {r.items?.map((it) => (
                          <div key={it.id} className="flex justify-between">
                            <span>
                              {it.product_name} ({it.color}, {it.size})
                            </span>
                            <span>× {it.quantity}</span>
                          </div>
                        ))}
                      </div>

                      <div className="grid gap-2 sm:grid-cols-2">
                        <div>
                          <label className="text-[11px] font-semibold text-stone-500">
                            Phí phạt (tự tính: {formatVnd(autoPenalty)})
                          </label>
                          <input
                            type="number"
                            min={0}
                            placeholder={String(autoPenalty)}
                            value={returnPenaltyOverride[r.id] ?? ''}
                            onChange={(e) =>
                              setReturnPenaltyOverride((prev) => ({
                                ...prev,
                                [r.id]: e.target.value,
                              }))
                            }
                            className="input-lac text-xs"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-stone-500">
                            Ghi chú tình trạng đồ
                          </label>
                          <input
                            placeholder="Nguyên vẹn / Mất khuy..."
                            value={returnNoteInput[r.id] ?? ''}
                            onChange={(e) =>
                              setReturnNoteInput((prev) => ({
                                ...prev,
                                [r.id]: e.target.value,
                              }))
                            }
                            className="input-lac text-xs"
                          />
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleReturnRental(r)}
                        className="btn-primary w-full py-2.5 text-xs"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Nhận trả đồ &amp; Hoàn cọc (Chuyển xưởng giặt là)
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: Fitting Bookings */}
        {activeTab === 'fittings' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-3xl border border-stone-200 bg-white p-4">
              <div>
                <h2 className="font-serif text-lg font-bold text-lac-crimson">
                  Lịch Hẹn Khách Thử Đồ Tại Cửa Hàng
                </h2>
                <p className="text-xs text-stone-500">
                  Khách đặt lịch từ Web hoặc CSKH; hỗ trợ chuyển thông tin sang quầy chốt đơn 1 chạm.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowResolvedFittings((v) => !v)}
                className="btn-outline text-xs"
              >
                {showResolvedFittings ? 'Ẩn lịch đã hoàn tất' : 'Xem cả lịch đã xong'}
              </button>
            </div>

            {visibleFittings.length === 0 ? (
              <div className="card-lac p-10 text-center text-sm text-stone-500">
                Hiện không có lịch hẹn thử đồ nào đang chờ.
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {visibleFittings.map((tk) => (
                  <div key={tk.id} className="card-lac flex flex-col justify-between p-5">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-sm font-bold text-lac-crimson">
                          {tk.ticket_code}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            tk.status === 'RESOLVED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : tk.status === 'IN_PROGRESS'
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-sky-100 text-sky-900'
                          }`}
                        >
                          {TICKET_STATUS_LABEL[tk.status] || tk.status}
                        </span>
                      </div>
                      <div className="mt-1.5 text-sm font-bold text-lac-ink">
                        {tk.customer_name} • {tk.customer_phone}
                      </div>
                      {tk.reference_code && (
                        <div className="mt-1 text-xs font-semibold text-lac-jade">
                          Mẫu hẹn thử: {tk.reference_code}
                        </div>
                      )}
                      {tk.notes && (
                        <p className="mt-2 whitespace-pre-line rounded-xl bg-lac-cream/70 p-2.5 text-xs text-stone-700">
                          {tk.notes}
                        </p>
                      )}
                      <div className="mt-2 text-[11px] text-stone-400">
                        Đặt lúc: {formatDateTime(tk.created_at)}
                      </div>
                    </div>

                    {tk.status !== 'RESOLVED' && (
                      <div className="mt-4 flex flex-wrap gap-2 border-t border-stone-100 pt-3">
                        <button
                          type="button"
                          onClick={() => handleFittingToCheckout(tk)}
                          className="btn-primary flex-1 py-2 text-xs"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          Chốt đơn ngay
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMarkFittingTried(tk)}
                          className="btn-outline flex-1 py-2 text-xs"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Đánh dấu đã thử
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Open Shift Modal */}
        {openShiftModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
            <form
              onSubmit={handleOpenShift}
              className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-stone-200 pb-3">
                <h3 className="font-serif text-xl font-bold text-lac-crimson">
                  Mở Ca Làm Việc Quầy POS
                </h3>
                <button
                  type="button"
                  onClick={() => setOpenShiftModal(false)}
                  className="p-1 text-stone-400 hover:text-lac-crimson"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="mt-4 space-y-3">
                <p className="text-xs text-stone-600">
                  Nhập số tiền mặt lẻ ban đầu trong ngăn kéo két thu ngân trước khi bắt đầu thu tiền mặt trong ca.
                </p>
                <div>
                  <label className="label-lac">Tiền mặt đầu ca (VNĐ)</label>
                  <input
                    required
                    type="number"
                    min={0}
                    step={10000}
                    value={openingCash}
                    onChange={(e) => setOpeningCash(Number(e.target.value))}
                    className="input-lac text-base font-bold"
                  />
                </div>
              </div>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setOpenShiftModal(false)}
                  className="btn-outline text-xs"
                >
                  Hủy
                </button>
                <button type="submit" className="btn-primary text-xs">
                  Xác nhận Mở ca POS
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Close Shift Modal */}
        {closeShiftModal && currentShift && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
            <form
              onSubmit={handleCloseShift}
              className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-stone-200 pb-3">
                <h3 className="font-serif text-xl font-bold text-lac-crimson">
                  Chốt Ca Cuối Ngày (Ca #{currentShift.id})
                </h3>
                <button
                  type="button"
                  onClick={() => setCloseShiftModal(false)}
                  className="p-1 text-stone-400 hover:text-lac-crimson"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="mt-4 space-y-3 text-xs">
                <div className="space-y-1.5 rounded-2xl bg-lac-cream p-3.5">
                  <div className="flex justify-between">
                    <span className="text-stone-600">Tiền mặt đầu ca:</span>
                    <strong>{formatVnd(currentShift.opening_cash)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-600">Doanh thu tiền mặt phát sinh:</span>
                    <strong>
                      {formatVnd(
                        Number(currentShift.system_cash_expected) -
                          Number(currentShift.opening_cash)
                      )}
                    </strong>
                  </div>
                  <div className="flex justify-between border-t border-stone-200 pt-1.5 text-sm">
                    <span className="font-bold text-lac-ink">
                      Hệ thống dự kiến trong két:
                    </span>
                    <strong className="text-lac-crimson">
                      {formatVnd(currentShift.system_cash_expected)}
                    </strong>
                  </div>
                </div>

                <div>
                  <label className="label-lac">Tiền mặt thực đếm cuối ca (VNĐ)</label>
                  <input
                    required
                    type="number"
                    min={0}
                    value={closingCash}
                    onChange={(e) => setClosingCash(Number(e.target.value))}
                    className="input-lac text-base font-bold"
                  />
                </div>

                <div
                  className={`rounded-xl p-2.5 font-semibold ${
                    shiftVariance === 0
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'bg-amber-50 text-amber-900'
                  }`}
                >
                  Chênh lệch đối chiếu:{' '}
                  {shiftVariance === 0
                    ? '0đ (Khớp két tuyệt đối)'
                    : `${shiftVariance > 0 ? '+' : ''}${formatVnd(shiftVariance)}`}
                </div>
              </div>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCloseShiftModal(false)}
                  className="btn-outline text-xs"
                >
                  Hủy
                </button>
                <button type="submit" className="btn-primary text-xs">
                  Chốt ca &amp; Gửi Kế toán đối soát
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Thermal Receipt Modal */}
        {receipt && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-3xl border border-stone-300 bg-white p-6 font-mono text-xs shadow-2xl">
              <div className="border-b border-dashed border-stone-400 pb-3 text-center">
                <div className="font-serif text-base font-bold text-lac-crimson">
                  QUẦN ÁO LẠC VIỆT
                </div>
                <div className="text-[10px] text-stone-500">
                  128 Phố Huế, Hai Bà Trưng, Hà Nội
                </div>
                <div className="mt-1 font-bold uppercase">
                  {receipt.kind === 'RENTAL'
                    ? 'PHIẾU HỢP ĐỒNG THUÊ'
                    : receipt.kind === 'OFFLINE_QUEUED'
                    ? 'BIÊN NHẬN POS OFFLINE'
                    : 'HÓA ĐƠN BÁN LẺ POS'}
                </div>
                <div className="text-sm font-bold text-lac-crimson">{receipt.code}</div>
                <div className="text-[10px] text-stone-500">
                  {formatDateTime(receipt.created_at)}
                </div>
              </div>

              <div className="space-y-1 border-b border-dashed border-stone-400 py-3">
                <div>Khách: {receipt.customer_name}</div>
                <div>SĐT: {receipt.customer_phone}</div>
                <div>Thanh toán: {receipt.payment_method}</div>
                {receipt.rental_period && <div>Thời hạn: {receipt.rental_period}</div>}
              </div>

              <div className="space-y-1.5 border-b border-dashed border-stone-400 py-3">
                {receipt.lines.map((l, idx) => (
                  <div key={idx} className="flex justify-between gap-2">
                    <span className="flex-1">
                      {l.name} ×{l.qty}
                    </span>
                    <span className="font-bold">{formatVnd(l.price)}</span>
                  </div>
                ))}
              </div>

              <div className="space-y-1 py-3">
                {receipt.discount_amount > 0 && (
                  <div className="flex justify-between">
                    <span>Giảm giá {receipt.promo_code}:</span>
                    <span>-{formatVnd(receipt.discount_amount)}</span>
                  </div>
                )}
                {receipt.points_redeemed > 0 && (
                  <div className="flex justify-between">
                    <span>Đổi {receipt.points_redeemed} điểm:</span>
                    <span>
                      -
                      {formatVnd(
                        receipt.points_redeemed *
                          Number(sysConfig.loyalty_point_value_vnd || 500)
                      )}
                    </span>
                  </div>
                )}
                {receipt.deposit_amount !== undefined && (
                  <div className="flex justify-between">
                    <span>Tiền cọc thuê:</span>
                    <span>
                      {receipt.deposit_waived
                        ? '0đ (Miễn cọc GOLD)'
                        : formatVnd(receipt.deposit_amount)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between border-t border-stone-200 pt-1.5 text-sm font-bold">
                  <span>TỔNG CỘNG:</span>
                  <span>
                    {formatVnd(receipt.total_amount + (receipt.deposit_amount || 0))}
                  </span>
                </div>
                {receipt.earned_points ? (
                  <div className="pt-1 text-center text-[11px] font-bold text-emerald-700">
                    +{receipt.earned_points} điểm thưởng đã cộng vào thẻ!
                  </div>
                ) : null}
              </div>

              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="btn-outline flex-1 py-2 text-xs"
                >
                  <Printer className="h-3.5 w-3.5" />
                  In nhiệt
                </button>
                <button
                  type="button"
                  onClick={() => setReceipt(null)}
                  className="btn-primary flex-1 py-2 text-xs"
                >
                  Đóng hóa đơn
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </RoleGate>
  );
}
