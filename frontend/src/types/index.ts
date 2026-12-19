export type RoleCode =
  | 'ADMIN'
  | 'SHOP_MANAGER'
  | 'INVENTORY_MANAGER'
  | 'WAREHOUSE_STAFF'
  | 'SALES_STAFF'
  | 'ACCOUNTANT'
  | 'CS_STAFF'
  | 'SHIPPER'
  | 'CUSTOMER';

export type Gender = 'MALE' | 'FEMALE' | 'OTHER';
export type SkinUndertone = 'WARM' | 'COOL' | 'NEUTRAL';
export type BodyShape =
  | 'HOURGLASS'
  | 'PEAR'
  | 'RECTANGLE'
  | 'INVERTED_TRIANGLE'
  | 'APPLE';
export type LoyaltyTier = 'BRONZE' | 'SILVER' | 'GOLD';
export type ListingType = 'SALE_ONLY' | 'RENT_ONLY' | 'BOTH';
export type VariantSize = 'S' | 'M' | 'L' | 'XL' | 'Freesize';

export interface CustomerProfile {
  gender: Gender | null;
  height_cm: number | null;
  weight_kg: number | null;
  skin_undertone: SkinUndertone | null;
  body_shape: BodyShape | null;
  preferred_size: string | null;
  saved_tryon_photos?: string[];
  updated_at?: string;
}

export interface LoyaltyAccount {
  user_id?: number;
  member_code: string;
  points_balance: number;
  total_spent: number;
  tier: LoyaltyTier;
  updated_at?: string;
}

export interface AuthUser {
  id: number;
  full_name: string;
  email: string;
  phone: string;
  role: RoleCode;
  role_name?: string;
  permissions?: string[];
  is_active?: boolean | number;
  created_at?: string;
  profile: CustomerProfile | null;
  loyalty: LoyaltyAccount | null;
}

export interface SystemConfig {
  loyalty_earn_rate_vnd: number;
  loyalty_point_value_vnd: number;
  rental_late_penalty_per_day: number;
  loyalty_silver_threshold: number;
  loyalty_gold_threshold: number;
}

export interface Category {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  product_count?: number;
}

export interface ProductVariant {
  id: number;
  product_id: number;
  sku: string;
  color: string;
  size: VariantSize;
  image_url?: string | null;
  available_qty: number;
  rented_qty: number;
  laundry_qty: number;
  min_stock_alert: number;
  body_shape_tags: string | null;
  undertone_tags: string | null;
  qr_token: string;
}

export interface Product {
  id: number;
  category_id: number;
  category_name: string;
  category_slug: string;
  sku_prefix: string;
  name: string;
  listing_type: ListingType;
  base_price: number;
  rental_price_per_day: number;
  deposit_amount: number;
  material: string | null;
  cultural_story: string | null;
  image_url: string | null;
  is_active: boolean | number;
  total_available: number;
  total_rented: number;
  total_laundry: number;
  variants: ProductVariant[];
}

export interface Promotion {
  id: number;
  code: string;
  name: string;
  holiday_theme: string | null;
  description: string | null;
  discount_type: 'PERCENT' | 'FIXED_AMOUNT';
  discount_value: number;
  min_order_amount: number;
  applicable_to: 'ALL' | 'SALE' | 'RENTAL';
  start_date: string;
  end_date: string;
  is_active: boolean | number;
}

export interface CartSaleItem {
  variant_id: number;
  product_id: number;
  product_name: string;
  sku: string;
  color: string;
  size: VariantSize;
  unit_price: number;
  quantity: number;
  max_qty: number;
  image_url: string | null;
}

export interface CartRentalItem {
  variant_id: number;
  product_id: number;
  product_name: string;
  sku: string;
  color: string;
  size: VariantSize;
  daily_price: number;
  deposit_price: number;
  quantity: number;
  max_qty: number;
  image_url: string | null;
}

export interface PointTransaction {
  id: number;
  user_id: number;
  order_id: number | null;
  rental_id: number | null;
  order_code?: string | null;
  rental_code?: string | null;
  type: 'EARN' | 'REDEEM';
  points: number;
  description: string;
  created_at: string;
}

export interface OrderRecord {
  id: number;
  order_code: string;
  customer_id: number | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  member_code?: string | null;
  staff_name?: string | null;
  shift_id?: number | null;
  channel: 'ONLINE_WEB' | 'POS_OFFLINE';
  promotion_code: string | null;
  discount_amount: number;
  points_redeemed: number;
  total_amount: number;
  payment_method: 'CASH' | 'QR_TRANSFER' | 'COD';
  payment_status: 'UNPAID' | 'PAID' | 'REFUNDED';
  order_status: 'PENDING' | 'PACKING' | 'SHIPPING' | 'COMPLETED' | 'CANCELLED';
  shipping_address?: string | null;
  created_at: string;
  shipment?: ShipmentRecord | null;
  items: Array<{
    id: number;
    variant_id: number;
    quantity: number;
    unit_price: number;
    sku: string;
    color: string;
    size: string;
    product_name: string;
  }>;
}

export interface RentalRecord {
  id: number;
  rental_code: string;
  customer_id: number | null;
  customer_name: string;
  customer_phone: string;
  member_code?: string | null;
  staff_name?: string | null;
  channel: 'ONLINE_WEB' | 'POS_OFFLINE';
  start_date: string;
  end_date: string;
  actual_return_date: string | null;
  promotion_code: string | null;
  discount_amount: number;
  points_redeemed: number;
  total_rental_fee: number;
  total_deposit: number;
  deposit_status: 'HELD' | 'REFUNDED' | 'DEDUCTED';
  penalty_fee: number;
  status: 'BOOKED' | 'SHIPPING' | 'ACTIVE' | 'RETURNED' | 'OVERDUE' | 'CANCELLED';
  shipping_address?: string | null;
  created_at: string;
  shipment?: ShipmentRecord | null;
  items: Array<{
    id: number;
    variant_id: number;
    quantity: number;
    daily_price: number;
    deposit_price: number;
    condition_note: string | null;
    sku: string;
    color: string;
    size: string;
    product_name: string;
  }>;
}

export interface PosShiftRecord {
  id: number;
  staff_id: number;
  staff_name?: string;
  opened_at: string;
  closed_at: string | null;
  opening_cash: number;
  closing_cash: number | null;
  system_cash_expected: number;
  is_reconciled: boolean | number;
  reconciled_by: number | null;
  reconciled_by_name?: string | null;
}

export interface ShipmentRecord {
  id: number;
  tracking_code: string;
  reference_type: 'ORDER' | 'RENTAL_DELIVERY' | 'RENTAL_PICKUP';
  reference_id: number;
  reference_code?: string | null;
  shipper_id: number | null;
  shipper_name?: string | null;
  shipper_phone?: string | null;
  recipient_name: string;
  recipient_phone: string;
  address: string;
  cod_amount: number;
  is_cod_collected: boolean | number;
  status: 'WAITING_PICKUP' | 'PICKED_UP' | 'DELIVERING' | 'DELIVERED' | 'FAILED';
  updated_at: string;
}

export interface CsTicketRecord {
  id: number;
  ticket_code: string;
  customer_name: string;
  customer_phone: string;
  reference_code: string | null;
  category: 'FITTING_BOOKING' | 'RETURN_REMINDER' | 'COMPLAINT' | 'CONSULTATION';
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';
  assigned_to: number | null;
  assigned_to_name?: string | null;
  notes: string | null;
  created_at: string;
}

export interface InventoryTxRecord {
  id: number;
  variant_id: number;
  sku: string;
  color: string;
  size: string;
  product_name: string;
  transaction_type:
    | 'STOCK_IN'
    | 'STOCK_OUT'
    | 'RENT_OUT'
    | 'RETURN_TO_LAUNDRY'
    | 'LAUNDRY_DONE'
    | 'ADJUSTMENT';
  quantity: number;
  performed_by_name?: string | null;
  note: string | null;
  created_at: string;
}

export interface AuditLogRecord {
  id: number;
  user_id: number | null;
  full_name?: string | null;
  email?: string | null;
  action: string;
  target_table: string;
  target_id: string | null;
  old_value: unknown;
  new_value: unknown;
  ip_address: string | null;
  created_at: string;
}
