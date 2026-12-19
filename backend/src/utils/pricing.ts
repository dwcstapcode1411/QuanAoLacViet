import { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { LoyaltyTier } from '../types/models';
import { getSystemConfig, SystemConfig } from './settings';

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const TIER_POINT_MULTIPLIER: Record<LoyaltyTier, number> = {
  BRONZE: 1.0,
  SILVER: 1.2,
  GOLD: 1.5,
};

export function calculateTier(totalSpent: number, cfg: SystemConfig): LoyaltyTier {
  if (totalSpent >= cfg.loyalty_gold_threshold) return 'GOLD';
  if (totalSpent >= cfg.loyalty_silver_threshold) return 'SILVER';
  return 'BRONZE';
}

export function calculateEarnedPoints(
  netPaidAmount: number,
  cfg: SystemConfig,
  tier: LoyaltyTier = 'BRONZE'
): number {
  if (netPaidAmount <= 0 || cfg.loyalty_earn_rate_vnd <= 0) return 0;
  const multiplier = TIER_POINT_MULTIPLIER[tier] ?? 1.0;
  return Math.floor((netPaidAmount / cfg.loyalty_earn_rate_vnd) * multiplier);
}

export function generateBusinessCode(prefix: string): string {
  const now = new Date();
  const stamp = `${now.getFullYear().toString().slice(-2)}${String(
    now.getMonth() + 1
  ).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${stamp}${rand}`;
}

export interface PromotionCalculationResult {
  code: string;
  name: string;
  holiday_theme: string | null;
  discount_type: 'PERCENT' | 'FIXED_AMOUNT';
  discount_value: number;
  discountAmount: number;
}

export async function validateAndComputePromotion(
  conn: PoolConnection,
  rawCode: string,
  subtotal: number,
  scope: 'SALE' | 'RENTAL'
): Promise<PromotionCalculationResult> {
  const code = rawCode.trim().toUpperCase();
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT id, code, name, holiday_theme, discount_type, discount_value,
            min_order_amount, applicable_to, start_date, end_date, is_active
     FROM promotions
     WHERE code = ?
     LIMIT 1`,
    [code]
  );

  if (rows.length === 0) {
    throw new HttpError(400, `Mã ưu đãi "${code}" không tồn tại.`);
  }

  const promo = rows[0];
  if (!promo.is_active) {
    throw new HttpError(400, `Mã ưu đãi "${code}" hiện đã tạm ngưng.`);
  }

  const now = new Date();
  const start = new Date(promo.start_date);
  const end = new Date(promo.end_date);
  if (now < start || now > end) {
    throw new HttpError(400, `Mã ưu đãi "${code}" chưa đến hạn hoặc đã hết hạn.`);
  }

  if (promo.applicable_to !== 'ALL' && promo.applicable_to !== scope) {
    const scopeLabel = promo.applicable_to === 'SALE' ? 'đơn mua hàng' : 'hợp đồng thuê';
    throw new HttpError(400, `Mã "${code}" chỉ áp dụng cho ${scopeLabel}.`);
  }

  const minAmount = Number(promo.min_order_amount || 0);
  if (subtotal < minAmount) {
    throw new HttpError(
      400,
      `Đơn tối thiểu ${minAmount.toLocaleString('vi-VN')}đ để áp dụng mã "${code}".`
    );
  }

  const discountVal = Number(promo.discount_value);
  const rawDiscount =
    promo.discount_type === 'PERCENT'
      ? Math.round((subtotal * discountVal) / 100)
      : Math.round(discountVal);

  const discountAmount = Math.min(subtotal, Math.max(0, rawDiscount));

  return {
    code: promo.code,
    name: promo.name,
    holiday_theme: promo.holiday_theme,
    discount_type: promo.discount_type,
    discount_value: discountVal,
    discountAmount,
  };
}

export async function redeemPointsInTx(
  conn: PoolConnection,
  params: {
    userId: number;
    requestedPoints: number;
    maxRedeemableVnd: number;
    orderId?: number | null;
    rentalId?: number | null;
    description: string;
  }
): Promise<{ pointsRedeemed: number; pointsDiscountVnd: number; pointValueVnd: number }> {
  const cfg = await getSystemConfig(conn);
  const requested = Math.max(0, Math.floor(params.requestedPoints || 0));
  if (requested === 0) {
    return {
      pointsRedeemed: 0,
      pointsDiscountVnd: 0,
      pointValueVnd: cfg.loyalty_point_value_vnd,
    };
  }

  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT user_id, points_balance FROM loyalty_accounts WHERE user_id = ? FOR UPDATE`,
    [params.userId]
  );

  if (rows.length === 0) {
    throw new HttpError(400, 'Tài khoản chưa kích hoạt thẻ thành viên Lạc Việt.');
  }

  const balance = Number(rows[0].points_balance || 0);
  if (requested > balance) {
    throw new HttpError(
      400,
      `Số điểm hiện có (${balance} điểm) không đủ để quy đổi ${requested} điểm.`
    );
  }

  const maxPointsByAmount = Math.floor(
    params.maxRedeemableVnd / cfg.loyalty_point_value_vnd
  );
  const actualPoints = Math.min(requested, maxPointsByAmount);
  const pointsDiscountVnd = actualPoints * cfg.loyalty_point_value_vnd;

  if (actualPoints > 0) {
    await conn.query(
      `UPDATE loyalty_accounts SET points_balance = points_balance - ? WHERE user_id = ?`,
      [actualPoints, params.userId]
    );
    await conn.query(
      `INSERT INTO point_transactions (user_id, order_id, rental_id, type, points, description)
       VALUES (?, ?, ?, 'REDEEM', ?, ?)`,
      [
        params.userId,
        params.orderId ?? null,
        params.rentalId ?? null,
        actualPoints,
        params.description,
      ]
    );
  }

  return {
    pointsRedeemed: actualPoints,
    pointsDiscountVnd,
    pointValueVnd: cfg.loyalty_point_value_vnd,
  };
}

export async function earnPointsAndUpdateTierInTx(
  conn: PoolConnection,
  params: {
    userId: number;
    spentAmount: number;
    orderId?: number | null;
    rentalId?: number | null;
    description: string;
  }
): Promise<{ earnedPoints: number; newTier: LoyaltyTier; multiplier: number }> {
  const cfg = await getSystemConfig(conn);

  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT user_id, points_balance, total_spent, tier FROM loyalty_accounts WHERE user_id = ? FOR UPDATE`,
    [params.userId]
  );

  let currentSpent = 0;
  let currentTier: LoyaltyTier = 'BRONZE';
  if (rows.length === 0) {
    const memberCode = `LV-${100000 + params.userId}`;
    await conn.query(
      `INSERT INTO loyalty_accounts (user_id, member_code, points_balance, total_spent, tier)
       VALUES (?, ?, 0, 0, 'BRONZE')`,
      [params.userId, memberCode]
    );
  } else {
    currentSpent = Number(rows[0].total_spent || 0);
    currentTier = (rows[0].tier as LoyaltyTier) || 'BRONZE';
  }

  const multiplier = TIER_POINT_MULTIPLIER[currentTier] ?? 1.0;
  const earnedPoints = calculateEarnedPoints(params.spentAmount, cfg, currentTier);
  const newTotalSpent = currentSpent + Math.max(0, params.spentAmount);
  const newTier = calculateTier(newTotalSpent, cfg);

  await conn.query(
    `UPDATE loyalty_accounts
     SET points_balance = points_balance + ?, total_spent = ?, tier = ?
     WHERE user_id = ?`,
    [earnedPoints, newTotalSpent, newTier, params.userId]
  );

  if (earnedPoints > 0) {
    await conn.query(
      `INSERT INTO point_transactions (user_id, order_id, rental_id, type, points, description)
       VALUES (?, ?, ?, 'EARN', ?, ?)`,
      [
        params.userId,
        params.orderId ?? null,
        params.rentalId ?? null,
        earnedPoints,
        `${params.description} (x${multiplier} ${currentTier})`,
      ]
    );
  }

  return { earnedPoints, newTier, multiplier };
}
