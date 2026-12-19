'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Briefcase, Loader2 } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { ROLE_INFO } from '@/lib/format';

export default function WorkspaceRedirectPage() {
  const router = useRouter();
  const { user, authLoading } = useApp();

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace('/profile');
      return;
    }
    const target = ROLE_INFO[user.role]?.homePath || '/profile';
    router.replace(target);
  }, [user, authLoading, router]);

  return (
    <div className="mx-auto max-w-lg rounded-3xl border border-stone-200 bg-white p-10 text-center shadow-sm">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-lac-gold/20 text-lac-crimson">
        {authLoading ? (
          <Loader2 className="h-6 w-6 animate-spin" />
        ) : (
          <Briefcase className="h-6 w-6" />
        )}
      </div>
      <h1 className="mt-4 font-serif text-xl font-bold text-lac-ink">
        Đang điều hướng Không gian Làm việc...
      </h1>
      <p className="mt-2 text-sm text-lac-muted">
        {user
          ? `Tài khoản ${user.full_name} (${ROLE_INFO[user.role]?.label}) đang được chuyển tới phân hệ chuyên trách.`
          : 'Vui lòng đăng nhập để mở phân hệ làm việc theo vai trò.'}
      </p>
      {user && (
        <Link
          href={ROLE_INFO[user.role]?.homePath || '/profile'}
          className="mt-5 inline-flex items-center gap-2 rounded-full bg-lac-crimson px-5 py-2.5 text-sm font-bold text-white"
        >
          Chuyển ngay <ArrowRight className="h-4 w-4" />
        </Link>
      )}
    </div>
  );
}
