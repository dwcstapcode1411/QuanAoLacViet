'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ArrowLeft,
  BarChart3,
  Briefcase,
  Calculator,
  Headset,
  LogOut,
  Menu,
  PackageSearch,
  ShieldCheck,
  Store,
  Truck,
  Warehouse,
  X,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { ROLE_INFO } from '@/lib/format';
import { RoleCode } from '@/types';

interface NavModule {
  href: string;
  label: string;
  shortDesc: string;
  roles: RoleCode[];
  icon: React.ReactNode;
}

const INTERNAL_MODULES: NavModule[] = [
  {
    href: '/owner',
    label: 'Dashboard Chủ shop',
    shortDesc: 'Doanh thu & Ưu đãi lễ',
    roles: ['SHOP_MANAGER', 'ADMIN'],
    icon: <BarChart3 className="h-4 w-4" />,
  },
  {
    href: '/inventory',
    label: 'Quản lý Kho Toàn diện',
    shortDesc: 'Kiểm kê, Tồn & Sản phẩm',
    roles: ['INVENTORY_MANAGER', 'SHOP_MANAGER', 'ADMIN'],
    icon: <PackageSearch className="h-4 w-4" />,
  },
  {
    href: '/pos',
    label: 'Thu ngân POS',
    shortDesc: 'Bán, Thuê, Offline & Ca',
    roles: ['SALES_STAFF', 'SHOP_MANAGER', 'ADMIN'],
    icon: <Store className="h-4 w-4" />,
  },
  {
    href: '/warehouse',
    label: 'Kho vận & Giặt là',
    shortDesc: 'Đóng gói, Giặt hấp, Nhập kho',
    roles: ['WAREHOUSE_STAFF', 'INVENTORY_MANAGER', 'SHOP_MANAGER', 'ADMIN'],
    icon: <Warehouse className="h-4 w-4" />,
  },
  {
    href: '/shipper',
    label: 'Shipper Giao vận',
    shortDesc: 'Lấy hàng, Giao & Thu COD',
    roles: ['SHIPPER', 'SHOP_MANAGER', 'ADMIN'],
    icon: <Truck className="h-4 w-4" />,
  },
  {
    href: '/accounting',
    label: 'Kế toán Đối soát',
    shortDesc: 'Chốt ca, COD, Tiền cọc, CSV',
    roles: ['ACCOUNTANT', 'SHOP_MANAGER', 'ADMIN'],
    icon: <Calculator className="h-4 w-4" />,
  },
  {
    href: '/cs',
    label: 'Chăm sóc Khách hàng',
    shortDesc: 'Thử đồ & Nhắc hạn trả',
    roles: ['CS_STAFF', 'SHOP_MANAGER', 'ADMIN'],
    icon: <Headset className="h-4 w-4" />,
  },
  {
    href: '/admin',
    label: 'Quản trị Hệ thống',
    shortDesc: '9 Vai trò, Cài đặt & Audit',
    roles: ['ADMIN'],
    icon: <ShieldCheck className="h-4 w-4" />,
  },
];

interface RoleGateProps {
  allowedRoles: RoleCode[];
  pageTitle: string;
  pageSubtitle?: string;
  children: React.ReactNode;
}

export default function RoleGate({
  allowedRoles,
  pageTitle,
  pageSubtitle,
  children,
}: RoleGateProps) {
  const pathname = usePathname();
  const { user, authLoading, logout } = useApp();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  if (authLoading) {
    return (
      <div className="mx-auto max-w-4xl py-16 text-center text-sm text-lac-muted">
        Đang xác thực quyền truy cập không gian tác nghiệp...
      </div>
    );
  }

  const isAuthorized = Boolean(user && allowedRoles.includes(user.role));

  if (!isAuthorized) {
    return (
      <div className="mx-auto max-w-2xl rounded-3xl border border-stone-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-lac-sand text-lac-crimson">
          <Briefcase className="h-7 w-7" />
        </div>
        <h1 className="mt-4 font-serif text-2xl font-bold text-lac-crimson">
          {pageTitle}
        </h1>
        {pageSubtitle && (
          <p className="mt-1 text-sm text-stone-600">{pageSubtitle}</p>
        )}
        <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-950">
          <div>
            Phân hệ yêu cầu vai trò:{' '}
            <strong>
              {allowedRoles.map((r) => ROLE_INFO[r]?.label || r).join(', ')}
            </strong>
          </div>
          {user && (
            <div className="mt-1">
              Tài khoản hiện tại: <strong>{user.full_name}</strong> (
              {ROLE_INFO[user.role]?.label || user.role})
            </div>
          )}
        </div>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/profile" className="btn-primary text-xs">
            Đăng nhập / Đổi vai trò
          </Link>
          {user && user.role !== 'CUSTOMER' && (
            <Link href="/workspace" className="btn-outline text-xs">
              Vào Không gian của tôi
            </Link>
          )}
          <Link href="/" className="btn-outline text-xs">
            <ArrowLeft className="h-3.5 w-3.5" />
            Quay về Trang chủ cửa hàng
          </Link>
        </div>
      </div>
    );
  }

  const visibleModules = INTERNAL_MODULES.filter((m) =>
    m.roles.includes(user!.role)
  );
  const roleInfo = ROLE_INFO[user!.role];

  const isRouteActive = (href: string) => {
    if (href === '/shipper' && pathname === '/logistics') return true;
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <div className="lg:grid lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start lg:gap-6">
      {/* Desktop Sticky Sidebar */}
      <aside className="hidden lg:sticky lg:top-20 lg:flex lg:flex-col lg:gap-4 lg:rounded-3xl lg:border lg:border-stone-200 lg:bg-white lg:p-4 lg:shadow-sm">
        <div className="rounded-2xl bg-gradient-to-br from-lac-crimson to-[#631811] p-4 text-lac-cream">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-amber-200">
            Không Gian Tác Nghiệp
          </div>
          <div className="mt-1 font-serif text-base font-bold leading-snug">
            {user!.full_name}
          </div>
          <span className="mt-2 inline-block rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-100">
            {roleInfo.label}
          </span>
        </div>

        <div>
          <div className="px-2 text-[11px] font-bold uppercase tracking-wider text-stone-400">
            Phân hệ được cấp quyền ({visibleModules.length})
          </div>
          <nav className="mt-2 space-y-1.5">
            {visibleModules.map((mod) => {
              const active = isRouteActive(mod.href);
              return (
                <Link
                  key={mod.href}
                  href={mod.href}
                  className={`flex items-start gap-2.5 rounded-2xl px-3 py-2.5 transition ${
                    active
                      ? 'bg-lac-crimson text-white shadow-sm'
                      : 'text-lac-ink hover:bg-lac-sand/70'
                  }`}
                >
                  <span className={`mt-0.5 shrink-0 ${active ? 'text-lac-gold' : 'text-lac-crimson'}`}>
                    {mod.icon}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold leading-tight">{mod.label}</div>
                    <div
                      className={`mt-0.5 truncate text-[10px] ${
                        active ? 'text-amber-100/90' : 'text-stone-500'
                      }`}
                    >
                      {mod.shortDesc}
                    </div>
                  </div>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2 border-t border-stone-200 pt-3">
          <Link
            href="/"
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-lac-crimson/30 bg-lac-cream px-3 py-2 text-xs font-bold text-lac-crimson transition hover:bg-lac-sand"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Quay về Trang chủ cửa hàng
          </Link>
          <button
            type="button"
            onClick={logout}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-stone-200 px-3 py-2 text-xs font-semibold text-stone-600 transition hover:bg-red-50 hover:text-red-700"
          >
            <LogOut className="h-3.5 w-3.5" />
            Đăng xuất / Đổi ca
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="min-w-0 space-y-5">
        {/* Compact Mobile Internal Menu */}
        <div className="rounded-2xl border border-stone-200 bg-white p-3 shadow-sm lg:hidden">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${roleInfo.badgeClass}`}>
                {roleInfo.label}
              </span>
              <span className="truncate text-xs font-bold text-lac-ink">
                {user!.full_name}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Link
                href="/"
                className="inline-flex items-center gap-1 rounded-xl border border-stone-200 bg-lac-cream px-2.5 py-1.5 text-[11px] font-bold text-lac-crimson"
              >
                <ArrowLeft className="h-3 w-3" />
                Cửa hàng
              </Link>
              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                className="inline-flex items-center gap-1 rounded-xl bg-lac-crimson px-2.5 py-1.5 text-[11px] font-bold text-white"
              >
                {mobileMenuOpen ? <X className="h-3.5 w-3.5" /> : <Menu className="h-3.5 w-3.5" />}
                Menu
              </button>
            </div>
          </div>

          <div className="mt-2.5 flex gap-1.5 overflow-x-auto pb-1">
            {visibleModules.map((mod) => {
              const active = isRouteActive(mod.href);
              return (
                <Link
                  key={mod.href}
                  href={mod.href}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'bg-lac-crimson text-white shadow-sm'
                      : 'border border-stone-200 bg-lac-cream/70 text-lac-ink'
                  }`}
                >
                  {mod.icon}
                  <span>{mod.label}</span>
                </Link>
              );
            })}
          </div>

          {mobileMenuOpen && (
            <div className="mt-2 border-t border-stone-100 pt-2 flex items-center justify-between text-xs">
              <Link
                href="/profile"
                className="font-semibold text-lac-crimson underline"
                onClick={() => setMobileMenuOpen(false)}
              >
                Chuyển tài khoản
              </Link>
              <button
                type="button"
                onClick={logout}
                className="font-semibold text-red-700"
              >
                Đăng xuất
              </button>
            </div>
          )}
        </div>

        {children}
      </div>
    </div>
  );
}
