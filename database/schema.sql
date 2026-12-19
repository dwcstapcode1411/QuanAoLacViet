-- ============================================================================
-- Lạc Việt Smart Retail — Enterprise O2O Architecture (9 Roles, 22 Tables)
-- Chuẩn MySQL 8.0 (InnoDB, utf8mb4_unicode_ci)
-- Sẵn sàng import vào MySQL Workbench để xuất sơ đồ EER Diagram
-- ============================================================================

CREATE DATABASE IF NOT EXISTS lac_viet_smart_retail
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE lac_viet_smart_retail;

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS ai_analysis_logs;
DROP TABLE IF EXISTS cs_tickets;
DROP TABLE IF EXISTS shipments;
DROP TABLE IF EXISTS point_transactions;
DROP TABLE IF EXISTS rental_items;
DROP TABLE IF EXISTS rentals;
DROP TABLE IF EXISTS order_items;
DROP TABLE IF EXISTS orders;
DROP TABLE IF EXISTS pos_shifts;
DROP TABLE IF EXISTS inventory_transactions;
DROP TABLE IF EXISTS product_variants;
DROP TABLE IF EXISTS products;
DROP TABLE IF EXISTS categories;
DROP TABLE IF EXISTS promotions;
DROP TABLE IF EXISTS loyalty_accounts;
DROP TABLE IF EXISTS customer_profiles;
DROP TABLE IF EXISTS audit_logs;
DROP TABLE IF EXISTS system_settings;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS role_permissions;
DROP TABLE IF EXISTS permissions;
DROP TABLE IF EXISTS roles;
-- Clean up legacy v1 table if upgrading in place
DROP TABLE IF EXISTS fitting_reservations;

SET FOREIGN_KEY_CHECKS = 1;

-- ============================================================================
-- NHÓM 1: PHÂN QUYỀN & HỆ THỐNG (6 bảng)
-- ============================================================================

-- 1. roles: 9 vai trò hệ thống
CREATE TABLE roles (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code ENUM(
    'ADMIN',
    'SHOP_MANAGER',
    'INVENTORY_MANAGER',
    'WAREHOUSE_STAFF',
    'SALES_STAFF',
    'ACCOUNTANT',
    'CS_STAFF',
    'SHIPPER',
    'CUSTOMER'
  ) NOT NULL,
  name VARCHAR(100) NOT NULL,
  description VARCHAR(255) NULL,
  CONSTRAINT uq_roles_code UNIQUE (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. permissions: Danh sách quyền hạn chi tiết theo phân hệ
CREATE TABLE permissions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(80) NOT NULL,
  module_name VARCHAR(60) NOT NULL,
  description VARCHAR(255) NULL,
  CONSTRAINT uq_permissions_code UNIQUE (code),
  INDEX idx_permissions_module (module_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. role_permissions: Ma trận phân quyền RBAC (PK kép)
CREATE TABLE role_permissions (
  role_id INT NOT NULL,
  permission_id INT NOT NULL,
  PRIMARY KEY (role_id, permission_id),
  CONSTRAINT fk_rp_role FOREIGN KEY (role_id)
    REFERENCES roles (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_rp_permission FOREIGN KEY (permission_id)
    REFERENCES permissions (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. users: Tài khoản nhân sự, đối tác giao vận & khách hàng
CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  role_id INT NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(150) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_users_email UNIQUE (email),
  CONSTRAINT fk_users_role FOREIGN KEY (role_id)
    REFERENCES roles (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  INDEX idx_users_role (role_id),
  INDEX idx_users_phone (phone),
  INDEX idx_users_active (is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. system_settings: Tham số cấu hình hệ thống động
CREATE TABLE system_settings (
  setting_key VARCHAR(100) PRIMARY KEY,
  setting_value VARCHAR(255) NOT NULL,
  description VARCHAR(255) NULL,
  updated_by INT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_settings_updated_by FOREIGN KEY (updated_by)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. audit_logs: Nhật ký kiểm toán thao tác nhạy cảm
CREATE TABLE audit_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NULL,
  action VARCHAR(100) NOT NULL,
  target_table VARCHAR(80) NOT NULL,
  target_id VARCHAR(80) NULL,
  old_value JSON NULL,
  new_value JSON NULL,
  ip_address VARCHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_audit_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE,
  INDEX idx_audit_user (user_id),
  INDEX idx_audit_target (target_table, target_id),
  INDEX idx_audit_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- NHÓM 2: KHÁCH HÀNG, THÀNH VIÊN & KHUYẾN MÃI (4 bảng)
-- ============================================================================

-- 7. customer_profiles: Hồ sơ số đo, tông da & dáng người
CREATE TABLE customer_profiles (
  user_id INT PRIMARY KEY,
  gender ENUM('MALE', 'FEMALE', 'OTHER') NULL DEFAULT 'FEMALE',
  height_cm DECIMAL(5,1) NULL,
  weight_kg DECIMAL(5,1) NULL,
  skin_undertone ENUM('WARM', 'COOL', 'NEUTRAL') NULL,
  body_shape ENUM('HOURGLASS', 'PEAR', 'RECTANGLE', 'INVERTED_TRIANGLE', 'APPLE') NULL,
  preferred_size VARCHAR(10) NULL,
  saved_tryon_photos MEDIUMTEXT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_profiles_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_profiles_traits (skin_undertone, body_shape)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. loyalty_accounts: Thẻ thành viên QR & hạng tích điểm
CREATE TABLE loyalty_accounts (
  user_id INT PRIMARY KEY,
  member_code VARCHAR(30) NOT NULL,
  points_balance INT NOT NULL DEFAULT 0,
  total_spent DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  tier ENUM('BRONZE', 'SILVER', 'GOLD') NOT NULL DEFAULT 'BRONZE',
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT uq_loyalty_member_code UNIQUE (member_code),
  CONSTRAINT fk_loyalty_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_loyalty_tier (tier)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. promotions: Chương trình ưu đãi ngày lễ đặc biệt
CREATE TABLE promotions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(50) NOT NULL,
  name VARCHAR(150) NOT NULL,
  holiday_theme VARCHAR(120) NULL,
  description TEXT NULL,
  discount_type ENUM('PERCENT', 'FIXED_AMOUNT') NOT NULL,
  discount_value DECIMAL(10,2) NOT NULL,
  min_order_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  applicable_to ENUM('ALL', 'SALE', 'RENTAL') NOT NULL DEFAULT 'ALL',
  start_date DATETIME NOT NULL,
  end_date DATETIME NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  CONSTRAINT uq_promotions_code UNIQUE (code),
  INDEX idx_promotions_window (is_active, start_date, end_date),
  INDEX idx_promotions_scope (applicable_to)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- NHÓM 3: SẢN PHẨM & KHO VẬN (4 bảng)
-- ============================================================================

-- 10. categories: Danh mục sản phẩm
CREATE TABLE categories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  slug VARCHAR(120) NOT NULL,
  description TEXT NULL,
  CONSTRAINT uq_categories_slug UNIQUE (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. products: Sản phẩm (Bán đứt / Cho thuê / Song song)
CREATE TABLE products (
  id INT AUTO_INCREMENT PRIMARY KEY,
  category_id INT NOT NULL,
  sku_prefix VARCHAR(30) NOT NULL,
  name VARCHAR(200) NOT NULL,
  listing_type ENUM('SALE_ONLY', 'RENT_ONLY', 'BOTH') NOT NULL,
  base_price DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  rental_price_per_day DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  deposit_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  material VARCHAR(150) NULL,
  cultural_story TEXT NULL,
  image_url MEDIUMTEXT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  CONSTRAINT uq_products_sku_prefix UNIQUE (sku_prefix),
  CONSTRAINT fk_products_category FOREIGN KEY (category_id)
    REFERENCES categories (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  INDEX idx_products_category (category_id),
  INDEX idx_products_listing_type (listing_type),
  INDEX idx_products_active (is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 12. product_variants: Biến thể màu/size, định mức cảnh báo & mã QR
CREATE TABLE product_variants (
  id INT AUTO_INCREMENT PRIMARY KEY,
  product_id INT NOT NULL,
  sku VARCHAR(60) NOT NULL,
  color VARCHAR(60) NOT NULL,
  size ENUM('S', 'M', 'L', 'XL', 'Freesize') NOT NULL,
  available_qty INT NOT NULL DEFAULT 0,
  rented_qty INT NOT NULL DEFAULT 0,
  laundry_qty INT NOT NULL DEFAULT 0,
  min_stock_alert INT NOT NULL DEFAULT 3,
  body_shape_tags VARCHAR(255) NULL,
  undertone_tags VARCHAR(255) NULL,
  qr_token VARCHAR(100) NOT NULL,
  image_url MEDIUMTEXT NULL,
  CONSTRAINT uq_variants_sku UNIQUE (sku),
  CONSTRAINT uq_variants_qr_token UNIQUE (qr_token),
  CONSTRAINT fk_variants_product FOREIGN KEY (product_id)
    REFERENCES products (id) ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_variants_product (product_id),
  INDEX idx_variants_color_size (color, size)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 13. inventory_transactions: Sổ cái xuất nhập kho & chu trình giặt hấp
CREATE TABLE inventory_transactions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  variant_id INT NOT NULL,
  transaction_type ENUM(
    'STOCK_IN',
    'STOCK_OUT',
    'RENT_OUT',
    'RETURN_TO_LAUNDRY',
    'LAUNDRY_DONE',
    'ADJUSTMENT'
  ) NOT NULL,
  quantity INT NOT NULL,
  performed_by INT NULL,
  note VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_inv_tx_variant FOREIGN KEY (variant_id)
    REFERENCES product_variants (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_inv_tx_user FOREIGN KEY (performed_by)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE,
  INDEX idx_inv_tx_variant_date (variant_id, created_at),
  INDEX idx_inv_tx_type (transaction_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- NHÓM 4: BÁN HÀNG, CHO THUÊ, CA LÀM VIỆC, GIAO VẬN & CSKH (8 bảng + point_tx)
-- ============================================================================

-- 14. pos_shifts: Ca làm việc quầy POS & đối soát tiền mặt kế toán
CREATE TABLE pos_shifts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  staff_id INT NOT NULL,
  opened_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  closed_at DATETIME NULL,
  opening_cash DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  closing_cash DECIMAL(12,2) NULL,
  system_cash_expected DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  is_reconciled BOOLEAN NOT NULL DEFAULT FALSE,
  reconciled_by INT NULL,
  CONSTRAINT fk_shifts_staff FOREIGN KEY (staff_id)
    REFERENCES users (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_shifts_reconciled_by FOREIGN KEY (reconciled_by)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE,
  INDEX idx_shifts_staff_opened (staff_id, opened_at),
  INDEX idx_shifts_reconciled (is_reconciled)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 15. orders: Đơn hàng bán đứt (Web Online & POS Tại quầy)
CREATE TABLE orders (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_code VARCHAR(40) NOT NULL,
  customer_id INT NULL,
  staff_id INT NULL,
  shift_id INT NULL,
  channel ENUM('ONLINE_WEB', 'POS_OFFLINE') NOT NULL,
  promotion_code VARCHAR(50) NULL,
  discount_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  points_redeemed INT NOT NULL DEFAULT 0,
  total_amount DECIMAL(12,2) NOT NULL,
  payment_method ENUM('CASH', 'QR_TRANSFER', 'COD') NOT NULL,
  payment_status ENUM('UNPAID', 'PAID', 'REFUNDED') NOT NULL DEFAULT 'UNPAID',
  order_status ENUM('PENDING', 'PACKING', 'SHIPPING', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
  shipping_address TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_orders_code UNIQUE (order_code),
  CONSTRAINT fk_orders_customer FOREIGN KEY (customer_id)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_orders_staff FOREIGN KEY (staff_id)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_orders_shift FOREIGN KEY (shift_id)
    REFERENCES pos_shifts (id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_orders_promotion FOREIGN KEY (promotion_code)
    REFERENCES promotions (code) ON DELETE SET NULL ON UPDATE CASCADE,
  INDEX idx_orders_customer (customer_id),
  INDEX idx_orders_staff (staff_id),
  INDEX idx_orders_shift (shift_id),
  INDEX idx_orders_status (order_status, payment_status),
  INDEX idx_orders_channel_date (channel, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 16. order_items: Chi tiết mặt hàng bán đứt
CREATE TABLE order_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_id INT NOT NULL,
  variant_id INT NOT NULL,
  quantity INT NOT NULL,
  unit_price DECIMAL(10,2) NOT NULL,
  CONSTRAINT fk_order_items_order FOREIGN KEY (order_id)
    REFERENCES orders (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_order_items_variant FOREIGN KEY (variant_id)
    REFERENCES product_variants (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  INDEX idx_order_items_order (order_id),
  INDEX idx_order_items_variant (variant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 17. rentals: Hợp đồng thuê trang phục & quản lý tiền cọc
CREATE TABLE rentals (
  id INT AUTO_INCREMENT PRIMARY KEY,
  rental_code VARCHAR(40) NOT NULL,
  customer_id INT NULL,
  customer_name VARCHAR(120) NOT NULL,
  customer_phone VARCHAR(20) NOT NULL,
  staff_id INT NULL,
  channel ENUM('ONLINE_WEB', 'POS_OFFLINE') NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  actual_return_date DATE NULL,
  promotion_code VARCHAR(50) NULL,
  discount_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  points_redeemed INT NOT NULL DEFAULT 0,
  total_rental_fee DECIMAL(12,2) NOT NULL,
  total_deposit DECIMAL(12,2) NOT NULL,
  deposit_status ENUM('HELD', 'REFUNDED', 'DEDUCTED') NOT NULL DEFAULT 'HELD',
  penalty_fee DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  status ENUM('BOOKED', 'SHIPPING', 'ACTIVE', 'RETURNED', 'OVERDUE', 'CANCELLED') NOT NULL DEFAULT 'BOOKED',
  shipping_address TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_rentals_code UNIQUE (rental_code),
  CONSTRAINT fk_rentals_customer FOREIGN KEY (customer_id)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_rentals_staff FOREIGN KEY (staff_id)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_rentals_promotion FOREIGN KEY (promotion_code)
    REFERENCES promotions (code) ON DELETE SET NULL ON UPDATE CASCADE,
  INDEX idx_rentals_customer (customer_id),
  INDEX idx_rentals_staff (staff_id),
  INDEX idx_rentals_phone (customer_phone),
  INDEX idx_rentals_status_dates (status, start_date, end_date),
  INDEX idx_rentals_deposit (deposit_status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 18. rental_items: Chi tiết trang phục cho thuê
CREATE TABLE rental_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  rental_id INT NOT NULL,
  variant_id INT NOT NULL,
  quantity INT NOT NULL,
  daily_price DECIMAL(10,2) NOT NULL,
  deposit_price DECIMAL(10,2) NOT NULL,
  condition_note VARCHAR(255) NULL,
  CONSTRAINT fk_rental_items_rental FOREIGN KEY (rental_id)
    REFERENCES rentals (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_rental_items_variant FOREIGN KEY (variant_id)
    REFERENCES product_variants (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  INDEX idx_rental_items_rental (rental_id),
  INDEX idx_rental_items_variant (variant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 19. point_transactions: Nhật ký cộng & trừ điểm thành viên
CREATE TABLE point_transactions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  order_id INT NULL,
  rental_id INT NULL,
  type ENUM('EARN', 'REDEEM') NOT NULL,
  points INT NOT NULL,
  description VARCHAR(255) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_point_tx_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_point_tx_order FOREIGN KEY (order_id)
    REFERENCES orders (id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_point_tx_rental FOREIGN KEY (rental_id)
    REFERENCES rentals (id) ON DELETE SET NULL ON UPDATE CASCADE,
  INDEX idx_point_tx_user_date (user_id, created_at),
  INDEX idx_point_tx_order (order_id),
  INDEX idx_point_tx_rental (rental_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 20. shipments: Vận đơn giao hàng, giao đồ thuê & thu hồi đồ thuê (Shipper)
CREATE TABLE shipments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tracking_code VARCHAR(40) NOT NULL,
  reference_type ENUM('ORDER', 'RENTAL_DELIVERY', 'RENTAL_PICKUP') NOT NULL,
  reference_id INT NOT NULL,
  shipper_id INT NULL,
  recipient_name VARCHAR(120) NOT NULL,
  recipient_phone VARCHAR(20) NOT NULL,
  address TEXT NOT NULL,
  cod_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  is_cod_collected BOOLEAN NOT NULL DEFAULT FALSE,
  status ENUM('WAITING_PICKUP', 'PICKED_UP', 'DELIVERING', 'DELIVERED', 'FAILED') NOT NULL DEFAULT 'WAITING_PICKUP',
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT uq_shipments_tracking UNIQUE (tracking_code),
  CONSTRAINT fk_shipments_shipper FOREIGN KEY (shipper_id)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE,
  INDEX idx_shipments_ref (reference_type, reference_id),
  INDEX idx_shipments_shipper_status (shipper_id, status),
  INDEX idx_shipments_cod (is_cod_collected, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 21. cs_tickets: Phiếu chăm sóc khách hàng, đặt lịch thử đồ & nhắc trả
CREATE TABLE cs_tickets (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ticket_code VARCHAR(40) NOT NULL,
  customer_name VARCHAR(120) NOT NULL,
  customer_phone VARCHAR(20) NOT NULL,
  reference_code VARCHAR(40) NULL,
  category ENUM('FITTING_BOOKING', 'RETURN_REMINDER', 'COMPLAINT', 'CONSULTATION') NOT NULL,
  status ENUM('OPEN', 'IN_PROGRESS', 'RESOLVED') NOT NULL DEFAULT 'OPEN',
  assigned_to INT NULL,
  notes TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_cs_ticket_code UNIQUE (ticket_code),
  CONSTRAINT fk_cs_assigned_to FOREIGN KEY (assigned_to)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE,
  INDEX idx_cs_status_category (status, category),
  INDEX idx_cs_phone (customer_phone),
  INDEX idx_cs_assigned (assigned_to)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 22. ai_analysis_logs: Nhật ký phân tích AI dáng người & tông da
CREATE TABLE ai_analysis_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NULL,
  intent ENUM('BUY', 'RENT') NOT NULL,
  detected_undertone ENUM('WARM', 'COOL', 'NEUTRAL') NULL,
  detected_body_shape ENUM('HOURGLASS', 'PEAR', 'RECTANGLE', 'INVERTED_TRIANGLE', 'APPLE') NULL,
  recommended_variant_ids JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ai_logs_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE,
  INDEX idx_ai_logs_user (user_id, created_at),
  INDEX idx_ai_logs_intent (intent)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
