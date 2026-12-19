'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Download,
  FileText,
  Lock,
  Plus,
  Search,
  Settings,
  Shield,
  Unlock,
  Users,
} from 'lucide-react';
import RoleGate from '@/components/RoleGate';
import { useApp } from '@/context/AppContext';
import { apiFetch, API_BASE_URL, getStoredToken } from '@/lib/api';
import { formatDateTime, formatVnd, ROLE_INFO } from '@/lib/format';
import { AuditLogRecord, RoleCode, SystemConfig } from '@/types';

interface AdminUserRow {
  id: number;
  full_name: string;
  email: string;
  phone: string;
  role_code: RoleCode;
  role_name: string;
  is_active: boolean | number;
  member_code: string | null;
  created_at?: string;
}

interface RoleRow {
  id: number;
  code: RoleCode;
  name: string;
  description: string;
  user_count: number;
  permissions: Array<{ code: string; module_name: string }>;
}

const TARGET_TABLES = [
  'users',
  'system_settings',
  'products',
  'product_variants',
  'promotions',
  'pos_shifts',
  'orders',
  'rentals',
  'shipments',
  'system',
];

export default function AdminPage() {
  const { user } = useApp();
  const isAdmin = user?.role === 'ADMIN';

  const [activeTab, setActiveTab] = useState<'users' | 'settings' | 'audit'>('users');
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);

  // Audit Filters
  const [auditUserFilter, setAuditUserFilter] = useState('');
  const [auditActionFilter, setAuditActionFilter] = useState('');
  const [auditTableFilter, setAuditTableFilter] = useState('');

  // Settings
  const [config, setConfig] = useState<SystemConfig>({
    loyalty_earn_rate_vnd: 10000,
    loyalty_point_value_vnd: 500,
    rental_late_penalty_per_day: 50000,
    loyalty_silver_threshold: 1500000,
    loyalty_gold_threshold: 4000000,
  });

  // Create user form
  const [newRoleCode, setNewRoleCode] = useState<RoleCode>('SALES_STAFF');
  const [newFullName, setNewFullName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const loadAuditLogs = useCallback(async () => {
    if (!isAdmin) return;
    const params = new URLSearchParams();
    if (auditUserFilter.trim()) params.set('user_id', auditUserFilter.trim());
    if (auditActionFilter.trim()) params.set('action', auditActionFilter.trim());
    if (auditTableFilter.trim()) params.set('target_table', auditTableFilter.trim());
    const res = await apiFetch<{ logs: AuditLogRecord[] }>(
      `/api/admin/audit-logs?${params.toString()}`
    );
    setAuditLogs(res.logs || []);
  }, [isAdmin, auditUserFilter, auditActionFilter, auditTableFilter]);

  const loadAdminData = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const [usrRes, roleRes, setRes] = await Promise.all([
        apiFetch<{ users: AdminUserRow[] }>('/api/admin/users'),
        apiFetch<{ roles: RoleRow[] }>('/api/admin/roles'),
        apiFetch<{ config: SystemConfig }>('/api/admin/settings'),
      ]);
      setUsers(usrRes.users || []);
      setRoles(roleRes.roles || []);
      if (setRes.config) setConfig(setRes.config);
      await loadAuditLogs();
    } catch (err) {
      console.error(err);
    }
  }, [isAdmin, loadAuditLogs]);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          role_code: newRoleCode,
          full_name: newFullName,
          email: newEmail,
          phone: newPhone,
          password: newPassword,
        }),
      });
      setNewFullName('');
      setNewEmail('');
      setNewPhone('');
      setNewPassword('');
      setFeedback({ type: 'ok', text: res.message });
      await loadAdminData();
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  };

  const handleChangeRole = async (targetId: number, role_code: RoleCode) => {
    setFeedback(null);
    try {
      const res = await apiFetch<{ message: string }>(
        `/api/admin/users/${targetId}/role`,
        {
          method: 'PATCH',
          body: JSON.stringify({ role_code }),
        }
      );
      setFeedback({ type: 'ok', text: res.message });
      await loadAdminData();
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  };

  const handleToggleUserStatus = async (targetId: number, is_active: boolean) => {
    setFeedback(null);
    try {
      const res = await apiFetch<{ message: string }>(
        `/api/admin/users/${targetId}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ is_active }),
        }
      );
      setFeedback({ type: 'ok', text: res.message });
      await loadAdminData();
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify(config),
      });
      setFeedback({ type: 'ok', text: res.message });
      await loadAdminData();
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  };

  const handleDownloadBackup = async () => {
    setFeedback(null);
    try {
      const token = getStoredToken();
      const res = await fetch(`${API_BASE_URL}/api/admin/backup`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Không thể xuất sao lưu dữ liệu JSON.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `lac-viet-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setFeedback({
        type: 'ok',
        text: 'Đã tải xuống bản sao lưu toàn bộ 22 bảng CSDL dạng JSON.',
      });
      await loadAuditLogs();
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  };

  return (
    <RoleGate
      allowedRoles={['ADMIN']}
      pageTitle="Quản Trị Hệ Thống Lạc Việt"
      pageSubtitle="Vui lòng đăng nhập bằng tài khoản Quản trị viên hệ thống."
    >
      <div className="space-y-6">
        {/* Header + Export JSON Shortcut */}
        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-serif text-2xl font-bold text-lac-crimson sm:text-3xl">
                Quản Trị Hệ Thống &amp; Phân Quyền
              </h1>
              <p className="mt-1 text-xs text-stone-500">
                Quản lý nhân sự, phân quyền theo vai trò, cấu hình tham số vận hành và theo dõi nhật ký kiểm toán.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="inline-flex items-center gap-2 rounded-2xl bg-lac-jade px-4 py-2.5 text-xs font-bold text-white shadow hover:bg-emerald-900"
            >
              <Database className="h-4 w-4" />
              Sao lưu dữ liệu Hệ thống (JSON)
            </button>
          </div>

          {/* 3 Admin Tabs */}
          <div className="mt-5 flex flex-wrap gap-2 border-t border-stone-100 pt-4">
            <button
              type="button"
              onClick={() => setActiveTab('users')}
              className={`inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 text-xs font-bold transition ${
                activeTab === 'users'
                  ? 'bg-lac-crimson text-white shadow-sm'
                  : 'border border-stone-200 bg-white text-lac-ink hover:bg-lac-sand/60'
              }`}
            >
              <Users className="h-4 w-4" />
              Nhân sự &amp; Phân quyền ({users.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={`inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 text-xs font-bold transition ${
                activeTab === 'settings'
                  ? 'bg-lac-crimson text-white shadow-sm'
                  : 'border border-stone-200 bg-white text-lac-ink hover:bg-lac-sand/60'
              }`}
            >
              <Settings className="h-4 w-4" />
              Cấu hình Tham số Hệ thống
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('audit')}
              className={`inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 text-xs font-bold transition ${
                activeTab === 'audit'
                  ? 'bg-lac-crimson text-white shadow-sm'
                  : 'border border-stone-200 bg-white text-lac-ink hover:bg-lac-sand/60'
              }`}
            >
              <FileText className="h-4 w-4" />
              Nhật ký Kiểm toán ({auditLogs.length})
            </button>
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
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* TAB 1: Users & 9-Role RBAC */}
        {activeTab === 'users' && (
          <div className="space-y-6">
            <div className="grid gap-6 lg:grid-cols-12">
              <form
                onSubmit={handleCreateUser}
                className="card-lac h-fit space-y-3 p-6 lg:col-span-4"
              >
                <h2 className="flex items-center gap-2 font-serif text-lg font-bold text-lac-crimson">
                  <Plus className="h-5 w-5" />
                  Tạo Tài Khoản Nhân Sự Mới
                </h2>
                <div>
                  <label className="label-lac">Vai trò trong 9 vai trò *</label>
                  <select
                    value={newRoleCode}
                    onChange={(e) => setNewRoleCode(e.target.value as RoleCode)}
                    className="input-lac text-xs"
                  >
                    {roles.map((r) => (
                      <option key={r.code} value={r.code}>
                        {r.name} ({r.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label-lac">Họ và tên *</label>
                  <input
                    required
                    value={newFullName}
                    onChange={(e) => setNewFullName(e.target.value)}
                    placeholder="Nguyễn Văn An"
                    className="input-lac text-xs"
                  />
                </div>
                <div>
                  <label className="label-lac">Email đăng nhập *</label>
                  <input
                    required
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="nhansu@example.com"
                    className="input-lac text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="label-lac">Số điện thoại *</label>
                    <input
                      required
                      value={newPhone}
                      onChange={(e) => setNewPhone(e.target.value)}
                      placeholder="09xx xxx xxx"
                      className="input-lac text-xs"
                    />
                  </div>
                  <div>
                    <label className="label-lac">Mật khẩu khởi tạo *</label>
                    <input
                      required
                      type="password"
                      minLength={6}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Tối thiểu 6 ký tự..."
                      className="input-lac text-xs"
                    />
                  </div>
                </div>
                <button type="submit" className="btn-primary w-full py-2.5 text-xs">
                  Tạo tài khoản nhân sự
                </button>
              </form>

              <div className="card-lac space-y-3 p-6 lg:col-span-8">
                <h2 className="font-serif text-lg font-bold text-lac-crimson">
                  Danh Sách Tài Khoản &amp; Phân Quyền ({users.length})
                </h2>
                <div className="space-y-2">
                  {users.map((u) => {
                    const active = Boolean(u.is_active);
                    return (
                      <div
                        key={u.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 p-3.5 text-xs"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-lac-ink">
                              #{u.id} {u.full_name}
                            </span>
                            {u.member_code && (
                              <span className="font-mono text-lac-crimson">
                                ({u.member_code})
                              </span>
                            )}
                          </div>
                          <div className="text-stone-500">
                            {u.email} • {u.phone}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={u.role_code}
                            onChange={(e) =>
                              handleChangeRole(u.id, e.target.value as RoleCode)
                            }
                            className="rounded-xl border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
                          >
                            {roles.map((r) => (
                              <option key={r.code} value={r.code}>
                                {r.name} ({r.code})
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            onClick={() => handleToggleUserStatus(u.id, !active)}
                            className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-[11px] font-bold ${
                              active
                                ? 'bg-emerald-100 text-emerald-900 hover:bg-red-100 hover:text-red-800'
                                : 'bg-red-100 text-red-800 hover:bg-emerald-100 hover:text-emerald-900'
                            }`}
                          >
                            {active ? (
                              <>
                                <Unlock className="h-3.5 w-3.5" /> Đang hoạt động
                              </>
                            ) : (
                              <>
                                <Lock className="h-3.5 w-3.5" /> Đã khóa
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="card-lac p-6">
              <h2 className="flex items-center gap-2 font-serif text-lg font-bold text-lac-crimson">
                <Shield className="h-5 w-5 text-lac-gold" />
                Ma Trận Phân Quyền Động 9 Vai Trò
              </h2>
              <div className="mt-4 grid gap-3 md:grid-cols-3">
                {roles.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-2xl border border-stone-200 bg-lac-cream/60 p-4 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-bold ${
                          ROLE_INFO[r.code]?.badgeClass || 'bg-stone-100'
                        }`}
                      >
                        {r.name}
                      </span>
                      <span className="font-mono text-[10px] text-stone-500">
                        {r.code}
                      </span>
                    </div>
                    <p className="mt-2 text-stone-600">{r.description}</p>
                    <div className="mt-2 text-[11px] font-semibold text-stone-500">
                      Số tài khoản: <strong>{r.user_count}</strong> • Quyền hạn:{' '}
                      <strong>{r.permissions?.length || 0}</strong>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: System Settings */}
        {activeTab === 'settings' && (
          <form onSubmit={handleSaveSettings} className="card-lac space-y-5 p-6">
            <div className="border-b border-stone-100 pb-3">
              <h2 className="flex items-center gap-2 font-serif text-lg font-bold text-lac-crimson">
                <Settings className="h-5 w-5 text-lac-gold" />
                Cấu Hình Tham Số Vận Hành Hệ Thống
              </h2>
              <p className="mt-1 text-xs text-stone-500">
                Thay đổi có hiệu lực ngay cho POS, Giỏ hàng Web, Kế toán &amp; Chăm sóc khách hàng; mọi cập nhật đều tự động ghi nhật ký kiểm toán.
              </p>
            </div>

            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="label-lac">Tỷ lệ tích 1 điểm thưởng (VNĐ)</label>
                <input
                  required
                  type="number"
                  min={1000}
                  step={1000}
                  value={config.loyalty_earn_rate_vnd}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      loyalty_earn_rate_vnd: Number(e.target.value),
                    }))
                  }
                  className="input-lac font-bold"
                />
                <span className="text-[11px] text-stone-500">
                  Hiện tại: {formatVnd(config.loyalty_earn_rate_vnd)} chi tiêu = 1 điểm
                </span>
              </div>

              <div>
                <label className="label-lac">Giá trị quy đổi 1 điểm (VNĐ)</label>
                <input
                  required
                  type="number"
                  min={100}
                  step={100}
                  value={config.loyalty_point_value_vnd}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      loyalty_point_value_vnd: Number(e.target.value),
                    }))
                  }
                  className="input-lac font-bold"
                />
                <span className="text-[11px] text-stone-500">
                  Hiện tại: 1 điểm giảm {formatVnd(config.loyalty_point_value_vnd)}
                </span>
              </div>

              <div>
                <label className="label-lac">Mức phạt trễ hạn thuê / ngày (VNĐ)</label>
                <input
                  required
                  type="number"
                  min={0}
                  step={10000}
                  value={config.rental_late_penalty_per_day}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      rental_late_penalty_per_day: Number(e.target.value),
                    }))
                  }
                  className="input-lac font-bold"
                />
                <span className="text-[11px] text-stone-500">
                  Hiện tại: {formatVnd(config.rental_late_penalty_per_day)} / ngày trễ
                </span>
              </div>

              <div>
                <label className="label-lac">Ngưỡng nâng hạng Bạc (VNĐ)</label>
                <input
                  required
                  type="number"
                  min={0}
                  step={100000}
                  value={config.loyalty_silver_threshold}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      loyalty_silver_threshold: Number(e.target.value),
                    }))
                  }
                  className="input-lac font-bold"
                />
                <span className="text-[11px] text-stone-500">
                  Đạt hạng Bạc từ {formatVnd(config.loyalty_silver_threshold)}
                </span>
              </div>

              <div>
                <label className="label-lac">Ngưỡng nâng hạng Vàng (VNĐ)</label>
                <input
                  required
                  type="number"
                  min={0}
                  step={100000}
                  value={config.loyalty_gold_threshold}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      loyalty_gold_threshold: Number(e.target.value),
                    }))
                  }
                  className="input-lac font-bold"
                />
                <span className="text-[11px] text-stone-500">
                  Đạt hạng Vàng (Miễn cọc thuê đồ) từ{' '}
                  {formatVnd(config.loyalty_gold_threshold)}
                </span>
              </div>
            </div>

            <button type="submit" className="btn-primary px-6 py-3 text-xs">
              Lưu cấu hình Tham số Hệ thống
            </button>
          </form>
        )}

        {/* TAB 3: Audit Logs & System JSON Backup */}
        {activeTab === 'audit' && (
          <div className="card-lac space-y-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-4">
              <div>
                <h2 className="flex items-center gap-2 font-serif text-lg font-bold text-lac-crimson">
                  <FileText className="h-5 w-5 text-lac-gold" />
                  Nhật Ký Kiểm Toán Toàn Hệ Thống
                </h2>
                <p className="text-xs text-stone-500">
                  Theo dõi đầy đủ giá trị trước và sau thay đổi của mọi tác vụ quản trị quan trọng.
                </p>
              </div>

              <button
                type="button"
                onClick={handleDownloadBackup}
                className="inline-flex items-center gap-2 rounded-2xl bg-lac-jade px-4 py-2 text-xs font-bold text-white shadow hover:bg-emerald-900"
              >
                <Download className="h-4 w-4" />
                Sao lưu dữ liệu Hệ thống (Export JSON)
              </button>
            </div>

            {/* Filters: User, Action, Target Table */}
            <div className="grid gap-3 rounded-2xl border border-stone-200 bg-lac-cream/60 p-4 sm:grid-cols-4">
              <div>
                <label className="label-lac">Lọc theo Người dùng</label>
                <select
                  value={auditUserFilter}
                  onChange={(e) => setAuditUserFilter(e.target.value)}
                  className="input-lac text-xs"
                >
                  <option value="">Tất cả người dùng</option>
                  {users.map((u) => (
                    <option key={u.id} value={String(u.id)}>
                      #{u.id} {u.full_name} ({u.role_code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label-lac">Lọc theo Hành động</label>
                <input
                  value={auditActionFilter}
                  onChange={(e) => setAuditActionFilter(e.target.value)}
                  placeholder="VD: PRICE, ROLE, ADJUST, SETTING..."
                  className="input-lac text-xs"
                />
              </div>
              <div>
                <label className="label-lac">Lọc theo Bảng dữ liệu</label>
                <select
                  value={auditTableFilter}
                  onChange={(e) => setAuditTableFilter(e.target.value)}
                  className="input-lac text-xs"
                >
                  <option value="">Tất cả 22 bảng</option>
                  {TARGET_TABLES.map((tb) => (
                    <option key={tb} value={tb}>
                      {tb}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-end gap-2">
                <button
                  type="button"
                  onClick={loadAuditLogs}
                  className="btn-primary flex-1 py-2.5 text-xs"
                >
                  <Search className="h-3.5 w-3.5" />
                  Lọc nhật ký
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuditUserFilter('');
                    setAuditActionFilter('');
                    setAuditTableFilter('');
                  }}
                  className="btn-outline py-2.5 text-xs"
                >
                  Đặt lại
                </button>
              </div>
            </div>

            {auditLogs.length === 0 ? (
              <p className="py-8 text-center text-sm text-stone-500">
                Không có bản ghi kiểm toán nào khớp bộ lọc.
              </p>
            ) : (
              <div className="space-y-2.5">
                {auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-2xl border border-stone-200 bg-lac-cream/40 p-4 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-lg bg-lac-crimson px-2.5 py-0.5 font-mono font-bold text-white">
                          {log.action}
                        </span>
                        <span>
                          Bảng: <strong className="font-mono">{log.target_table}</strong> (ID:{' '}
                          <span className="font-mono">{log.target_id || '—'}</span>)
                        </span>
                        <span>
                          • Người thực hiện:{' '}
                          <strong>{log.full_name || `User #${log.user_id || 'System'}`}</strong>
                        </span>
                      </div>
                      <span className="text-stone-500">
                        {formatDateTime(log.created_at)}
                      </span>
                    </div>

                    <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                      <div className="rounded-xl border border-stone-200 bg-white p-2.5 font-mono text-[11px] text-stone-600">
                        <div className="mb-1 text-[10px] font-bold uppercase text-stone-400">
                          Giá trị trước thay đổi
                        </div>
                        <div className="break-all">
                          {log.old_value ? JSON.stringify(log.old_value) : '—'}
                        </div>
                      </div>
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-2.5 font-mono text-[11px] text-emerald-950">
                        <div className="mb-1 text-[10px] font-bold uppercase text-emerald-700">
                          Giá trị sau thay đổi
                        </div>
                        <div className="break-all">
                          {log.new_value ? JSON.stringify(log.new_value) : '—'}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </RoleGate>
  );
}
