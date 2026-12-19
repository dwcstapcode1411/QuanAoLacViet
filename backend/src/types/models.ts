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
export type SalesChannel = 'ONLINE_WEB' | 'POS_OFFLINE';
export type PaymentMethod = 'CASH' | 'QR_TRANSFER' | 'COD';
export type PaymentStatus = 'UNPAID' | 'PAID' | 'REFUNDED';
export type OrderStatus = 'PENDING' | 'PACKING' | 'SHIPPING' | 'COMPLETED' | 'CANCELLED';
export type DepositStatus = 'HELD' | 'REFUNDED' | 'DEDUCTED';
export type RentalStatus =
  | 'BOOKED'
  | 'SHIPPING'
  | 'ACTIVE'
  | 'RETURNED'
  | 'OVERDUE'
  | 'CANCELLED';
export type ShipmentRefType = 'ORDER' | 'RENTAL_DELIVERY' | 'RENTAL_PICKUP';
export type ShipmentStatus =
  | 'WAITING_PICKUP'
  | 'PICKED_UP'
  | 'DELIVERING'
  | 'DELIVERED'
  | 'FAILED';
export type InventoryTxType =
  | 'STOCK_IN'
  | 'STOCK_OUT'
  | 'RENT_OUT'
  | 'RETURN_TO_LAUNDRY'
  | 'LAUNDRY_DONE'
  | 'ADJUSTMENT';
export type CsCategory =
  | 'FITTING_BOOKING'
  | 'RETURN_REMINDER'
  | 'COMPLAINT'
  | 'CONSULTATION';
export type CsStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';

export interface AuthPayload {
  userId: number;
  email: string;
  role: RoleCode;
}
