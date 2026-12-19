import { BodyShape, ListingType, LoyaltyTier, RoleCode, SkinUndertone } from '@/types';

export function formatVnd(amount: number | string | null | undefined): string {
  const num = Number(amount || 0);
  return `${Math.round(num).toLocaleString('vi-VN')}đ`;
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateOnly(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 10);
  return d.toLocaleDateString('vi-VN');
}

export const ROLE_INFO: Record<
  RoleCode,
  { label: string; homePath: string; badgeClass: string }
> = {
  ADMIN: {
    label: 'Quản trị hệ thống',
    homePath: '/admin',
    badgeClass: 'bg-purple-100 text-purple-900',
  },
  SHOP_MANAGER: {
    label: 'Chủ shop quản lý',
    homePath: '/owner',
    badgeClass: 'bg-red-100 text-lac-crimson',
  },
  INVENTORY_MANAGER: {
    label: 'Quản lý kho',
    homePath: '/inventory',
    badgeClass: 'bg-amber-100 text-amber-900',
  },
  WAREHOUSE_STAFF: {
    label: 'Nhân viên kho',
    homePath: '/warehouse',
    badgeClass: 'bg-orange-100 text-orange-900',
  },
  SALES_STAFF: {
    label: 'NV Bán hàng POS',
    homePath: '/pos',
    badgeClass: 'bg-emerald-100 text-emerald-900',
  },
  ACCOUNTANT: {
    label: 'Kế toán',
    homePath: '/accounting',
    badgeClass: 'bg-sky-100 text-sky-900',
  },
  CS_STAFF: {
    label: 'Chăm sóc KH',
    homePath: '/cs',
    badgeClass: 'bg-pink-100 text-pink-900',
  },
  SHIPPER: {
    label: 'Shipper Giao vận',
    homePath: '/shipper',
    badgeClass: 'bg-indigo-100 text-indigo-900',
  },
  CUSTOMER: {
    label: 'Khách hàng',
    homePath: '/profile',
    badgeClass: 'bg-lac-sand text-lac-crimson',
  },
};

export const LISTING_TYPE_LABEL: Record<ListingType, string> = {
  SALE_ONLY: 'Chỉ bán',
  RENT_ONLY: 'Chỉ cho thuê',
  BOTH: 'Bán & Cho thuê',
};

export const TIER_LABEL: Record<LoyaltyTier, { label: string; badgeClass: string }> = {
  BRONZE: {
    label: 'Thành viên Đồng',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  SILVER: {
    label: 'Thành viên Bạc',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
  },
  GOLD: {
    label: 'Thành viên Vàng',
    badgeClass: 'bg-yellow-100 text-yellow-900 border-yellow-400',
  },
};

export const UNDERTONE_LABEL: Record<SkinUndertone, string> = {
  WARM: 'Tông da Ấm (Warm)',
  COOL: 'Tông da Lạnh (Cool)',
  NEUTRAL: 'Tông da Trung tính (Neutral)',
};

export const BODY_SHAPE_LABEL: Record<BodyShape, string> = {
  HOURGLASS: 'Đồng hồ cát (Hourglass)',
  PEAR: 'Quả lê (Pear)',
  RECTANGLE: 'Thước kẻ (Rectangle)',
  INVERTED_TRIANGLE: 'Tam giác ngược (Inverted Triangle)',
  APPLE: 'Quả táo (Apple)',
};

export const CS_CATEGORY_LABEL: Record<string, string> = {
  FITTING_BOOKING: 'Đặt lịch thử đồ',
  RETURN_REMINDER: 'Nhắc hạn trả đồ',
  COMPLAINT: 'Khiếu nại / Đổi trả',
  CONSULTATION: 'Tư vấn trang phục',
};

export const PAYMENT_METHOD_LABEL: Record<string, string> = {
  CASH: 'Tiền mặt',
  QR_TRANSFER: 'Chuyển khoản QR',
  COD: 'Thu hộ khi giao (COD)',
};

export const TICKET_STATUS_LABEL: Record<string, string> = {
  OPEN: 'Chờ tiếp nhận',
  IN_PROGRESS: 'Đang xử lý',
  RESOLVED: 'Đã hoàn tất',
};

export const RENTAL_STATUS_LABEL: Record<string, string> = {
  BOOKED: 'Đã giữ chỗ',
  SHIPPING: 'Đang giao đến khách',
  ACTIVE: 'Đang thuê',
  RETURNED: 'Đã trả đồ',
  OVERDUE: 'Quá hạn trả',
  CANCELLED: 'Đã hủy',
};

export const DEPOSIT_STATUS_LABEL: Record<string, string> = {
  HELD: 'Đang giữ cọc',
  REFUNDED: 'Đã hoàn / Miễn cọc',
  DEDUCTED: 'Khấu trừ phạt',
};

export const SHIPMENT_STATUS_LABEL: Record<string, string> = {
  WAITING_PICKUP: 'Chờ lấy tại shop',
  PICKED_UP: 'Shipper đã lấy hàng',
  DELIVERING: 'Đang đi giao',
  DELIVERED: 'Đã giao thành công',
  FAILED: 'Giao thất bại',
};

export const SHIPMENT_REF_LABEL: Record<string, string> = {
  ORDER: 'Đơn mua hàng',
  RENTAL_DELIVERY: 'Giao đồ thuê',
  RENTAL_PICKUP: 'Thu hồi đồ thuê',
};

export const PROMO_SCOPE_LABEL: Record<string, string> = {
  ALL: 'Mua & Thuê',
  SALE: 'Chỉ mua hàng',
  RENTAL: 'Chỉ cho thuê',
};

export const INVENTORY_TX_LABEL: Record<string, string> = {
  STOCK_IN: 'Nhập kho',
  STOCK_OUT: 'Xuất bán',
  RENT_OUT: 'Xuất cho thuê',
  RETURN_TO_LAUNDRY: 'Nhận trả -> Giặt là',
  LAUNDRY_DONE: 'Giặt xong -> Lên kệ',
  ADJUSTMENT: 'Điều chỉnh kiểm kê',
};
