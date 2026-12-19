'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Sparkles,
  ShoppingBag,
  UserCircle2,
  Store,
  LogOut,
  Crown,
  Truck,
  Award,
  Briefcase,
  Home,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { ROLE_INFO } from '@/lib/format';

export default function Navbar() {
  const pathname = usePathname();
  const { user, saleCart, rentalCart, logout } = useApp();

  const totalCartItems =
    saleCart.reduce((s, i) => s + i.quantity, 0) +
    rentalCart.reduce((s, i) => s + i.quantity, 0);

  const isInternalStaff = Boolean(user && user.role !== 'CUSTOMER');

  const navLink = (href: string, label: string, icon: React.ReactNode, badge?: number) => {
    const cleanHref = href.split('#')[0] || '/';
    const active =
      cleanHref === '/'
        ? pathname === '/'
        : pathname === cleanHref || pathname.startsWith(`${cleanHref}/`);
    return (
      <Link
        href={href}
        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
          active
            ? 'bg-lac-crimson text-white shadow-sm'
            : 'text-lac-ink hover:bg-lac-sand/80'
        }`}
      >
        {icon}
        <span>{label}</span>
        {badge !== undefined && badge > 0 && (
          <span
            className={`ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
              active ? 'bg-white text-lac-crimson' : 'bg-lac-crimson text-white'
            }`}
          >
            {badge}
          </span>
        )}
      </Link>
    );
  };

  return (
    <header className="sticky top-0 z-40 border-b border-stone-200/80 bg-lac-cream/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-lac-crimson text-lac-gold shadow-sm ring-2 ring-lac-gold/50">
            <Crown className="h-5 w-5" />
          </div>
          <div>
            <div className="font-serif text-base font-bold tracking-wide text-lac-crimson sm:text-lg">
              QUẦN ÁO LẠC VIỆT
            </div>
            <div className="text-[10px] font-medium uppercase tracking-widest text-lac-muted">
              Cổ Phục &amp; Thời Trang Việt
            </div>
          </div>
        </Link>

        <nav className="flex flex-wrap items-center gap-1">
          {navLink('/', 'Trang chủ', <Home className="h-3.5 w-3.5" />)}
          {navLink('/#catalog', 'Cửa hàng', <Store className="h-3.5 w-3.5" />)}
          {navLink('/stylist', 'Trợ lý AI Stylist', <Sparkles className="h-3.5 w-3.5" />)}
          {navLink('/tracking', 'Tra cứu đơn', <Truck className="h-3.5 w-3.5" />)}
          {navLink('/profile', 'Thẻ Thành Viên', <Award className="h-3.5 w-3.5" />)}
          {navLink('/cart', 'Giỏ hàng', <ShoppingBag className="h-3.5 w-3.5" />, totalCartItems)}
        </nav>

        <div className="flex flex-wrap items-center gap-2">
          {isInternalStaff && (
            <Link
              href="/workspace"
              className="inline-flex items-center gap-1.5 rounded-full bg-lac-gold px-3.5 py-1.5 text-xs font-bold text-lac-ink shadow-sm ring-2 ring-amber-300/60 transition hover:bg-amber-400"
            >
              <Briefcase className="h-3.5 w-3.5" />
              <span>Không gian Làm việc</span>
            </Link>
          )}

          {user ? (
            <div className="flex items-center gap-2 rounded-full border border-stone-200 bg-white px-3 py-1 text-xs shadow-sm">
              <Link
                href="/profile"
                className="max-w-[125px] truncate font-semibold text-lac-ink hover:text-lac-crimson"
              >
                {user.full_name}
              </Link>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  ROLE_INFO[user.role]?.badgeClass || 'bg-stone-100 text-stone-700'
                }`}
              >
                {ROLE_INFO[user.role]?.label || user.role}
              </span>
              {user.loyalty && (
                <span className="hidden rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-lac-jade md:inline">
                  {user.loyalty.points_balance} điểm
                </span>
              )}
              <button
                onClick={logout}
                title="Đăng xuất"
                className="rounded-full p-1 text-stone-500 transition hover:bg-stone-100 hover:text-lac-crimson"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <Link
              href="/profile"
              className="inline-flex items-center gap-1.5 rounded-full border border-lac-crimson px-3.5 py-1.5 text-xs font-semibold text-lac-crimson transition hover:bg-lac-crimson hover:text-white"
            >
              <UserCircle2 className="h-3.5 w-3.5" />
              <span>Đăng nhập / Tài khoản</span>
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
