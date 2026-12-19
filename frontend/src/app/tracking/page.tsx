'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  PackageSearch,
  Search,
  Sparkles,
  Truck,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { apiFetch } from '@/lib/api';
import OrderTrackingList from '@/components/OrderTrackingList';
import { OrderRecord, RentalRecord } from '@/types';

export default function TrackingPage() {
  const { user, refreshUser } = useApp();

  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchedOnce, setSearchedOnce] = useState(false);
  const [foundOrders, setFoundOrders] = useState<OrderRecord[]>([]);
  const [foundRentals, setFoundRentals] = useState<RentalRecord[]>([]);

  const [myOrders, setMyOrders] = useState<OrderRecord[]>([]);
  const [myRentals, setMyRentals] = useState<RentalRecord[]>([]);
  const [loadingMine, setLoadingMine] = useState(false);
  const [filterTab, setFilterTab] = useState<'ALL' | 'ORDERS' | 'RENTALS'>('ALL');
  const [notice, setNotice] = useState<string | null>(null);

  const loadMyHistory = useCallback(async () => {
    if (!user) return;
    setLoadingMine(true);
    try {
      const [ordRes, rntRes] = await Promise.all([
        apiFetch<{ orders: OrderRecord[] }>('/api/orders'),
        apiFetch<{ rentals: RentalRecord[] }>('/api/rentals'),
      ]);
      setMyOrders(ordRes.orders || []);
      setMyRentals(rntRes.rentals || []);
    } catch {
      // ignore if unauthorized
    } finally {
      setLoadingMine(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      loadMyHistory();
    } else {
      setMyOrders([]);
      setMyRentals([]);
    }
  }, [user, loadMyHistory]);

  const runSearch = async (rawValue: string) => {
    const clean = rawValue.trim();
    if (!clean) return;
    setSearching(true);
    setSearchError(null);
    setSearchedOnce(true);

    try {
      const isPhone = /^0?\d{8,12}$/.test(clean.replace(/\s+/g, ''));
      const qs = isPhone
        ? `phone=${encodeURIComponent(clean.replace(/\s+/g, ''))}`
        : `code=${encodeURIComponent(clean.toUpperCase())}`;
      const res = await apiFetch<{
        orders: OrderRecord[];
        rentals: RentalRecord[];
      }>(`/api/shipments/track?${qs}`);

      setFoundOrders(res.orders || []);
      setFoundRentals(res.rentals || []);
    } catch (err) {
      setSearchError((err as Error).message);
      setFoundOrders([]);
      setFoundRentals([]);
    } finally {
      setSearching(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runSearch(query);
  };

  const handleCancelRental = async (rentalId: number) => {
    setNotice(null);
    try {
      await apiFetch(`/api/rentals/${rentalId}/cancel`, { method: 'PATCH' });
      await loadMyHistory();
      await refreshUser();
      setNotice('Đã hủy phiếu đặt thuê và hoàn trả tồn kho / điểm tích lũy.');
    } catch (err) {
      setNotice((err as Error).message);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8">
      {/* Header & Search */}
      <section className="relative overflow-hidden rounded-3xl border border-lac-gold/40 bg-gradient-to-br from-lac-crimson via-[#741D15] to-[#4B120C] p-6 text-lac-cream shadow-lg md:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-amber-200">
              <Truck className="h-3.5 w-3.5 text-lac-gold" />
              Theo dõi Vận chuyển &amp; Giao nhận
            </span>
            <h1 className="mt-2 font-serif text-3xl font-bold">
              Tra Cứu Đơn Hàng, Phiếu Thuê &amp; Vận Chuyển
            </h1>
            <p className="mt-1 text-sm text-amber-100/90">
              Cập nhật tiến trình giao hàng trực tiếp cùng thời hạn trả đồ thuê và trạng thái tiền cọc.
            </p>
          </div>
          <Link
            href="/cart"
            className="rounded-xl border border-white/25 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20"
          >
            Đi tới Giỏ hàng
          </Link>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Nhập mã đơn (LV-ORD...), mã thuê (LV-RNT...), mã vận đơn (LV-SHP...) hoặc Số điện thoại..."
              className="w-full rounded-xl border border-white/20 bg-white py-3 pl-10 pr-4 text-sm text-lac-ink outline-none focus:ring-2 focus:ring-lac-gold"
            />
          </div>
          <button
            type="submit"
            disabled={searching || !query.trim()}
            className="rounded-xl bg-lac-gold px-6 py-3 text-sm font-bold text-lac-ink shadow hover:bg-amber-400 disabled:opacity-60"
          >
            {searching ? 'Đang tra cứu...' : 'Tra cứu ngay'}
          </button>
        </form>
      </section>

      {searchError && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {searchError}
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-900">
          {notice}
        </div>
      )}

      {/* Search Results */}
      {searchedOnce && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-serif text-xl font-bold text-lac-crimson">
              <PackageSearch className="h-5 w-5" />
              Kết quả tra cứu cho &ldquo;{query}&rdquo;
            </h2>
            <button
              type="button"
              onClick={() => {
                setSearchedOnce(false);
                setQuery('');
              }}
              className="text-xs font-semibold text-stone-500 hover:text-lac-crimson"
            >
              Đóng kết quả tìm kiếm
            </button>
          </div>
          <OrderTrackingList
            orders={foundOrders}
            rentals={foundRentals}
            emptyText="Không tìm thấy đơn mua, phiếu thuê hoặc vận đơn nào khớp thông tin vừa nhập."
          />
        </section>
      )}

      {/* Authenticated user's orders & rentals */}
      {user ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 font-serif text-2xl font-bold text-lac-crimson">
                <Sparkles className="h-5 w-5 text-lac-gold" />
                Đơn Mua, Phiếu Thuê &amp; Hành Trình Shipper Của Bạn
              </h2>
              <p className="text-xs text-stone-600">
                Tài khoản: <strong>{user.full_name}</strong> ({user.phone})
              </p>
            </div>
            <div className="flex gap-1.5 rounded-xl border border-stone-200 bg-white p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setFilterTab('ALL')}
                className={`rounded-lg px-3 py-1.5 ${
                  filterTab === 'ALL'
                    ? 'bg-lac-crimson text-white'
                    : 'text-stone-600 hover:bg-lac-sand'
                }`}
              >
                Tất cả ({myOrders.length + myRentals.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterTab('ORDERS')}
                className={`rounded-lg px-3 py-1.5 ${
                  filterTab === 'ORDERS'
                    ? 'bg-lac-crimson text-white'
                    : 'text-stone-600 hover:bg-lac-sand'
                }`}
              >
                Đơn mua ({myOrders.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterTab('RENTALS')}
                className={`rounded-lg px-3 py-1.5 ${
                  filterTab === 'RENTALS'
                    ? 'bg-lac-crimson text-white'
                    : 'text-stone-600 hover:bg-lac-sand'
                }`}
              >
                Phiếu thuê ({myRentals.length})
              </button>
            </div>
          </div>

          {loadingMine ? (
            <div className="card-lac p-8 text-center text-sm text-stone-500">
              Đang tải hành trình đơn hàng...
            </div>
          ) : (
            <OrderTrackingList
              orders={myOrders}
              rentals={myRentals}
              showOrders={filterTab === 'ALL' || filterTab === 'ORDERS'}
              showRentals={filterTab === 'ALL' || filterTab === 'RENTALS'}
              onCancelRental={handleCancelRental}
              emptyText="Tài khoản của bạn chưa có đơn hàng hoặc phiếu thuê nào."
            />
          )}
        </section>
      ) : (
        <div className="card-lac flex flex-wrap items-center justify-between gap-4 bg-lac-sand/50 p-6">
          <div>
            <h3 className="font-serif text-lg font-bold text-lac-crimson">
              Bạn muốn xem tự động tất cả đơn hàng và lịch sử thẻ?
            </h3>
            <p className="text-xs text-stone-600">
              Đăng nhập bằng tài khoản Thành Viên để hệ thống hiển thị toàn bộ đơn mua, phiếu thuê và tiền cọc không cần nhập mã.
            </p>
          </div>
          <Link href="/profile" className="btn-primary text-xs">
            Đăng nhập / Xem Thẻ Thành Viên
          </Link>
        </div>
      )}
    </div>
  );
}
