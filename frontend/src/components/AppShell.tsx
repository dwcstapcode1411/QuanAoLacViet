'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Navbar from '@/components/Navbar';

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isKiosk = pathname === '/kiosk' || pathname?.startsWith('/kiosk/');

  if (isKiosk) {
    return (
      <div className="min-h-screen bg-lac-cream bg-heritage-pattern text-lac-ink antialiased">
        <main className="mx-auto max-w-6xl px-4 py-4 sm:px-6">{children}</main>
      </div>
    );
  }

  return (
    <>
      <Navbar />
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
        {children}
      </main>
      <footer className="mt-16 border-t border-stone-200 bg-white/80 py-8 text-center text-xs text-lac-muted">
        <div className="mx-auto max-w-7xl space-y-1.5 px-4">
          <p className="font-serif text-sm font-semibold text-lac-crimson">
            Quần Áo Lạc Việt &mdash; Tinh Hoa Cổ Phục &amp; Thời Trang Làng Nghề Việt
          </p>
          <p>
            128 Phố Huế, Hai Bà Trưng, Hà Nội &bull; Mở cửa 08:30 &ndash; 21:30 hằng ngày
          </p>
          <p className="pt-1">
            <Link href="/#catalog" className="font-semibold text-lac-ink hover:text-lac-crimson hover:underline">
              Bộ sưu tập
            </Link>
            {' • '}
            <Link href="/stylist" className="font-semibold text-lac-crimson hover:underline">
              Trợ lý AI Stylist
            </Link>
            {' • '}
            <Link href="/tracking" className="font-semibold text-lac-ink hover:text-lac-crimson hover:underline">
              Tra cứu đơn hàng
            </Link>
            {' • '}
            <Link href="/profile" className="font-semibold text-lac-ink hover:text-lac-crimson hover:underline">
              Thẻ Thành Viên
            </Link>
          </p>
        </div>
      </footer>
    </>
  );
}
