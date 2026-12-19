import { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { pool } from '../config/db';
import { InventoryTxType } from '../types/models';

export interface SystemConfig {
  loyalty_earn_rate_vnd: number;
  loyalty_point_value_vnd: number;
  rental_late_penalty_per_day: number;
  loyalty_silver_threshold: number;
  loyalty_gold_threshold: number;
}

export async function getSystemConfig(conn?: PoolConnection): Promise<SystemConfig> {
  const executor = conn ?? pool;
  const [rows] = await executor.query<RowDataPacket[]>(
    `SELECT setting_key, setting_value FROM system_settings`
  );
  const map = new Map<string, number>();
  for (const r of rows) {
    const n = Number(r.setting_value);
    if (Number.isFinite(n)) map.set(r.setting_key, n);
  }
  return {
    loyalty_earn_rate_vnd: map.get('loyalty_earn_rate_vnd') || 10000,
    loyalty_point_value_vnd: map.get('loyalty_point_value_vnd') || 500,
    rental_late_penalty_per_day: map.get('rental_late_penalty_per_day') || 50000,
    loyalty_silver_threshold: map.get('loyalty_silver_threshold') || 1500000,
    loyalty_gold_threshold: map.get('loyalty_gold_threshold') || 4000000,
  };
}

export async function writeAuditLog(
  userId: number | null | undefined,
  action: string,
  targetTable: string,
  targetId: string | number | null | undefined,
  oldVal: unknown = null,
  newVal: unknown = null,
  options?: { conn?: PoolConnection | null; ipAddress?: string | null }
): Promise<void> {
  const executor = options?.conn ?? pool;
  await executor.query(
    `INSERT INTO audit_logs
      (user_id, action, target_table, target_id, old_value, new_value, ip_address)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      userId ?? null,
      action,
      targetTable,
      targetId !== undefined && targetId !== null ? String(targetId) : null,
      oldVal !== undefined && oldVal !== null ? JSON.stringify(oldVal) : null,
      newVal !== undefined && newVal !== null ? JSON.stringify(newVal) : null,
      options?.ipAddress ?? '127.0.0.1',
    ]
  );
}

export async function recordInventoryTransaction(
  conn: PoolConnection,
  params: {
    variantId: number;
    transactionType: InventoryTxType;
    quantity: number;
    performedBy?: number | null;
    note?: string | null;
  }
): Promise<void> {
  await conn.query(
    `INSERT INTO inventory_transactions
      (variant_id, transaction_type, quantity, performed_by, note)
     VALUES (?, ?, ?, ?, ?)`,
    [
      params.variantId,
      params.transactionType,
      params.quantity,
      params.performedBy ?? null,
      params.note ?? null,
    ]
  );
}

export function parseSavedTryonPhotos(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw
      .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      .map((x) => x.trim())
      .slice(0, 4);
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed
          .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          .map((x) => x.trim())
          .slice(0, 4);
      }
    } catch {
      return [];
    }
  }
  return [];
}

export async function saveTryonPhotoToProfile(
  userId: number,
  photoDataUrl: string
): Promise<string[]> {
  const clean = photoDataUrl.trim();
  if (!clean) return [];

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT saved_tryon_photos FROM customer_profiles WHERE user_id = ? LIMIT 1`,
    [userId]
  );
  const existing = rows.length > 0 ? parseSavedTryonPhotos(rows[0].saved_tryon_photos) : [];
  const next = [clean, ...existing.filter((p) => p !== clean)].slice(0, 4);

  await pool.query(
    `INSERT INTO customer_profiles (user_id, saved_tryon_photos)
     VALUES (?, ?)
     ON DUPLICATE KEY UPDATE saved_tryon_photos = VALUES(saved_tryon_photos)`,
    [userId, JSON.stringify(next)]
  );
  return next;
}
