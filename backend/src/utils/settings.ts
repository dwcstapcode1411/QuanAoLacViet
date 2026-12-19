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
