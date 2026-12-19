import type { Metadata } from 'next';
import './globals.css';
import { AppProvider } from '@/context/AppContext';
import AppShell from '@/components/AppShell';

export const metadata: Metadata = {
  title: 'Quần Áo Lạc Việt | Cổ Phục & Thời Trang Làng Nghề Việt',
  description:
    'Quần Áo Lạc Việt — Cửa hàng mua sắm và cho thuê Cổ phục, Áo dài, trang phục chất liệu làng nghề Việt Nam cùng thẻ thành viên QR và Trợ lý AI Stylist.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi">
      <body className="min-h-screen bg-lac-cream bg-heritage-pattern text-lac-ink antialiased">
        <AppProvider>
          <AppShell>{children}</AppShell>
        </AppProvider>
      </body>
    </html>
  );
}
