-- ============================================================================
-- Lạc Việt Smart Retail — Dữ liệu mẫu tiếng Việt (9 Vai Trò, 22 Bảng)
-- Mật khẩu mặc định cho toàn bộ 9 tài khoản mẫu: 123456
-- ============================================================================

USE lac_viet_smart_retail;
SET NAMES utf8mb4;

-- ----------------------------------------------------------------------------
-- 1. Roles (9 vai trò)
-- ----------------------------------------------------------------------------
INSERT INTO roles (id, code, name, description) VALUES
  (1, 'ADMIN', 'Quản trị hệ thống', 'Toàn quyền cấu hình hệ thống, phân quyền RBAC, quản lý người dùng và xem nhật ký kiểm toán.'),
  (2, 'SHOP_MANAGER', 'Chủ shop / Quản lý cửa hàng', 'Điều hành toàn bộ doanh thu bán lẻ & trực tuyến, phê duyệt khuyến mãi ngày lễ, giám sát kho, POS và nhân sự.'),
  (3, 'INVENTORY_MANAGER', 'Quản lý kho', 'Quản trị định mức tồn kho, danh mục sản phẩm, cảnh báo thiếu hàng và điều phối nhập/xuất.'),
  (4, 'WAREHOUSE_STAFF', 'Nhân viên kho', 'Thực hiện nhập kho, đóng gói đơn hàng online, xử lý giặt hấp sau thuê và bàn giao cho Shipper.'),
  (5, 'SALES_STAFF', 'Nhân viên bán hàng POS', 'Vận hành quầy POS tại cửa hàng, quét QR sản phẩm/thẻ thành viên, giao nhận thuê và chốt ca.'),
  (6, 'ACCOUNTANT', 'Kế toán', 'Đối soát tiền mặt ca POS, kiểm tra thu hộ COD từ Shipper, quản lý cọc thuê và báo cáo tài chính.'),
  (7, 'CS_STAFF', 'Chăm sóc khách hàng', 'Tiếp nhận lịch hẹn thử đồ tại cửa hàng, nhắc hạn trả cổ phục và giải quyết khiếu nại/tư vấn.'),
  (8, 'SHIPPER', 'Shipper đối tác giao vận', 'Nhận vận đơn giao hàng, giao cổ phục thuê tận nơi, thu hộ COD và thu hồi trang phục hết hạn.'),
  (9, 'CUSTOMER', 'Khách hàng', 'Mua sắm, đặt thuê trực tuyến, tích/đổi điểm thẻ QR thành viên và sử dụng AI Stylist.');

-- ----------------------------------------------------------------------------
-- 2. Permissions & Role-Permission Matrix
-- ----------------------------------------------------------------------------
INSERT INTO permissions (id, code, module_name, description) VALUES
  (1, 'SYSTEM_SETTINGS_MANAGE', 'SYSTEM', 'Cấu hình tham số hệ thống (tỷ lệ điểm, phí phạt)'),
  (2, 'USER_ROLE_MANAGE', 'SYSTEM', 'Quản lý tài khoản, khóa/mở và gán vai trò'),
  (3, 'AUDIT_LOG_VIEW', 'SYSTEM', 'Xem nhật ký kiểm toán toàn hệ thống'),
  (4, 'ANALYTICS_VIEW', 'ANALYTICS', 'Xem báo cáo doanh thu đa kênh và vận hành tổng hợp'),
  (5, 'PROMOTION_MANAGE', 'PROMOTION', 'Tạo và bật/tắt ưu đãi ngày lễ'),
  (6, 'PRODUCT_MANAGE', 'CATALOG', 'Thêm/sửa sản phẩm và định mức tồn kho'),
  (7, 'INVENTORY_OPERATE', 'WAREHOUSE', 'Nhập/xuất kho, giặt ủi hoàn tất và đóng gói đơn'),
  (8, 'POS_OPERATE', 'POS', 'Mở/đóng ca POS, bán/thuê tại quầy, quét QR'),
  (9, 'SHIPMENT_OPERATE', 'LOGISTICS', 'Nhận vận đơn, cập nhật giao hàng và xác nhận thu COD'),
  (10, 'FINANCE_RECONCILE', 'ACCOUNTING', 'Đối soát ca POS, đối soát COD và xử lý tiền cọc'),
  (11, 'CS_TICKET_MANAGE', 'CSKH', 'Xử lý phiếu thử đồ, nhắc trả thuê và khiếu nại'),
  (12, 'CUSTOMER_SELF_SERVICE', 'STOREFRONT', 'Mua hàng, đặt thuê, đặt thử đồ và xem thẻ QR');

INSERT INTO role_permissions (role_id, permission_id) VALUES
  -- ADMIN: full system + analytics
  (1, 1), (1, 2), (1, 3), (1, 4), (1, 5), (1, 6), (1, 7), (1, 8), (1, 9), (1, 10), (1, 11),
  -- SHOP_MANAGER: business & ops oversight
  (2, 1), (2, 3), (2, 4), (2, 5), (2, 6), (2, 7), (2, 8), (2, 9), (2, 10), (2, 11),
  -- INVENTORY_MANAGER
  (3, 4), (3, 6), (3, 7),
  -- WAREHOUSE_STAFF
  (4, 7),
  -- SALES_STAFF
  (5, 8), (5, 11),
  -- ACCOUNTANT
  (6, 4), (6, 10),
  -- CS_STAFF
  (7, 11),
  -- SHIPPER
  (8, 9),
  -- CUSTOMER
  (9, 12);

-- ----------------------------------------------------------------------------
-- 3. Users (9 tài khoản mẫu - mật khẩu đều là 123456)
-- ----------------------------------------------------------------------------
INSERT INTO users (id, role_id, full_name, email, phone, password_hash, is_active) VALUES
  (1, 1, 'Phạm Đức Anh (Admin)', 'admin@lacviet.vn', '0901000001', '$2a$10$C43GLLcpZE9MnV5k6.8TROET7tmbfOwaOMKAMNOrClRUf59GNfeDG', TRUE),
  (2, 2, 'Nguyễn Minh Quân (Chủ Shop)', 'owner@lacviet.vn', '0901000002', '$2a$10$C43GLLcpZE9MnV5k6.8TROET7tmbfOwaOMKAMNOrClRUf59GNfeDG', TRUE),
  (3, 3, 'Vũ Thanh Tùng (Quản lý Kho)', 'inv_manager@lacviet.vn', '0901000003', '$2a$10$C43GLLcpZE9MnV5k6.8TROET7tmbfOwaOMKAMNOrClRUf59GNfeDG', TRUE),
  (4, 4, 'Đỗ Hoàng Nam (NV Kho)', 'warehouse@lacviet.vn', '0901000004', '$2a$10$C43GLLcpZE9MnV5k6.8TROET7tmbfOwaOMKAMNOrClRUf59GNfeDG', TRUE),
  (5, 5, 'Trần Thu Hà (NV Bán hàng POS)', 'sales@lacviet.vn', '0901000005', '$2a$10$C43GLLcpZE9MnV5k6.8TROET7tmbfOwaOMKAMNOrClRUf59GNfeDG', TRUE),
  (6, 6, 'Lý Minh Thư (Kế toán)', 'accountant@lacviet.vn', '0901000006', '$2a$10$C43GLLcpZE9MnV5k6.8TROET7tmbfOwaOMKAMNOrClRUf59GNfeDG', TRUE),
  (7, 7, 'Hoàng Lan Anh (CSKH)', 'cskh@lacviet.vn', '0901000007', '$2a$10$C43GLLcpZE9MnV5k6.8TROET7tmbfOwaOMKAMNOrClRUf59GNfeDG', TRUE),
  (8, 8, 'Ngô Văn Hùng (Shipper)', 'shipper@lacviet.vn', '0901000008', '$2a$10$C43GLLcpZE9MnV5k6.8TROET7tmbfOwaOMKAMNOrClRUf59GNfeDG', TRUE),
  (9, 9, 'Lê Bảo Ngọc', 'khach@lacviet.vn', '0903000333', '$2a$10$C43GLLcpZE9MnV5k6.8TROET7tmbfOwaOMKAMNOrClRUf59GNfeDG', TRUE);

-- ----------------------------------------------------------------------------
-- 4. System Settings (Tham số hệ thống mặc định)
-- ----------------------------------------------------------------------------
INSERT INTO system_settings (setting_key, setting_value, description, updated_by) VALUES
  ('loyalty_earn_rate_vnd', '10000', 'Số tiền chi tiêu (VNĐ) để tích lũy 1 điểm thành viên', 1),
  ('loyalty_point_value_vnd', '500', 'Giá trị quy đổi 1 điểm thành tiền giảm giá (VNĐ)', 1),
  ('rental_late_penalty_per_day', '50000', 'Phí phạt trễ hạn trả đồ thuê mỗi ngày (VNĐ)', 1),
  ('loyalty_silver_threshold', '1500000', 'Tổng chi tiêu đạt hạng Bạc (SILVER)', 1),
  ('loyalty_gold_threshold', '4000000', 'Tổng chi tiêu đạt hạng Vàng (GOLD)', 1);

-- ----------------------------------------------------------------------------
-- 5. Hồ sơ khách hàng & Thẻ thành viên QR (khach@lacviet.vn -> user_id = 9)
-- ----------------------------------------------------------------------------
INSERT INTO customer_profiles (user_id, gender, height_cm, weight_kg, skin_undertone, body_shape, preferred_size) VALUES
  (9, 'FEMALE', 162.0, 51.0, 'WARM', 'HOURGLASS', 'M');

INSERT INTO loyalty_accounts (user_id, member_code, points_balance, total_spent, tier) VALUES
  (9, 'LV-100001', 180, 3676500.00, 'SILVER');

-- ----------------------------------------------------------------------------
-- 6. 4 Chương trình ưu đãi ngày lễ đặc biệt
-- ----------------------------------------------------------------------------
INSERT INTO promotions (id, code, name, holiday_theme, description, discount_type, discount_value, min_order_amount, applicable_to, start_date, end_date, is_active) VALUES
  (1, 'TETLACVIET', 'Du Xuân Cổ Phục — Tết Cổ Truyền', 'Tết Nguyên Đán', 'Giảm 15% cho mọi đơn mua sắm hoặc thuê cổ phục đón Tết Lạc Việt từ 500.000đ.', 'PERCENT', 15.00, 500000.00, 'ALL', '2026-01-01 00:00:00', '2027-12-31 23:59:59', TRUE),
  (2, 'GIOTO103', 'Về Nguồn Đất Tổ — Giỗ Tổ Hùng Vương', 'Giỗ Tổ Hùng Vương (10/3 ÂL)', 'Tặng ngay 100.000đ cho hóa đơn mua hoặc thuê trang phục truyền thống từ 600.000đ.', 'FIXED_AMOUNT', 100000.00, 600000.00, 'ALL', '2026-01-01 00:00:00', '2027-12-31 23:59:59', TRUE),
  (3, 'QUOCKHANH29', 'Tự Hào Sắc Việt — Quốc Khánh 2/9', 'Quốc khánh 2/9', 'Ưu đãi giảm 20% áp dụng cho toàn bộ sản phẩm mua sắm (đơn từ 800.000đ).', 'PERCENT', 20.00, 800000.00, 'SALE', '2026-01-01 00:00:00', '2027-12-31 23:59:59', TRUE),
  (4, 'KYYEU2026', 'Thanh Xuân Rực Rỡ — Mùa Kỷ Yếu HSSV', 'Mùa Kỷ yếu Học sinh - Sinh viên', 'Giảm trực tiếp 25% phí thuê cổ phục và áo dài kỷ yếu cho đơn thuê từ 300.000đ.', 'PERCENT', 25.00, 300000.00, 'RENTAL', '2026-01-01 00:00:00', '2027-12-31 23:59:59', TRUE);

-- ----------------------------------------------------------------------------
-- 7. 4 Danh mục & 12 Sản phẩm đặc trưng & 30 Biến thể
-- ----------------------------------------------------------------------------
INSERT INTO categories (id, name, slug, description) VALUES
  (1, 'Cổ phục & Áo dài cách tân', 'co-phuc-ao-dai', 'Cổ phục triều Nguyễn, Áo Tấc, Áo Ngũ Thân và Áo dài cách tân giữ trọn hồn Việt cho lễ hội, cưới hỏi và kỷ yếu.'),
  (2, 'Áo ứng dụng chất liệu Việt', 'ao-ung-dung', 'Trang phục thường ngày từ vải đũi Nam Cao, sợi tre và cotton hữu cơ mang họa tiết Đông Sơn, văn hóa dân gian.'),
  (3, 'Quần & Váy mộc', 'quan-vay-moc', 'Chân váy đụp xếp ly và quần ống rộng dệt từ lanh mộc, lụa lĩnh thoáng mát, thanh tao.'),
  (4, 'Phụ kiện thủ công Việt', 'phu-kien-thu-cong', 'Khăn lụa Vạn Phúc, túi thổ cẩm Tây Bắc và mấn đội đầu do các nghệ nhân làng nghề Việt chế tác thủ công.');

INSERT INTO products (id, category_id, sku_prefix, name, listing_type, base_price, rental_price_per_day, deposit_amount, material, cultural_story, image_url, is_active) VALUES
  (1, 1, 'LV-AT01', 'Áo Tấc Lạc Hồng', 'RENT_ONLY', 2800000.00, 350000.00, 1500000.00, 'Gấm Tơ Tằm Bảo Lộc & Lót Lụa Nha Xá', 'Phục dựng chuẩn mực từ lễ phục Ngũ Thân tay thụng thời Nguyễn. Tay áo rộng tượng trưng cho sự hào sảng, chính trực, tà áo dài thướt tha tôn vinh lễ nghi người Việt trong các dịp trọng đại.', '/images/products/ao-tac-lac-hong.svg', TRUE),
  (2, 1, 'LV-NB02', 'Nhật Bình Cách Tân Triều Nguyễn', 'RENT_ONLY', 4200000.00, 480000.00, 2200000.00, 'Gấm Dệt Hoa Văn Cổ & Tơ Óng Huế', 'Lấy cảm hứng từ thường phục hậu phi cung đình Huế với cổ chữ nhật ghép dải ngũ sắc tượng trưng cho ngũ hành tương sinh. Mỗi đường kim thêu tay được nghệ nhân cố đô thực hiện tỉ mỉ suốt 40 giờ.', '/images/products/nhat-binh-cach-tan.svg', TRUE),
  (3, 1, 'LV-NT03', 'Áo Dài Ngũ Thân Tay Chẽn', 'BOTH', 1850000.00, 240000.00, 1000000.00, 'Lụa Tơ Tằm Nha Xá 100%', 'Năm thân áo tượng trưng cho Tứ thân phụ mẫu và bản thân người mặc, kết hợp năm khuy đồng giữ đạo Nhân - Lễ - Nghĩa - Trí - Tín. Vừa vặn để dạo phố lễ Tết hoặc thuê chụp ảnh di sản.', '/images/products/ao-dai-ngu-than.svg', TRUE),
  (4, 1, 'LV-AD04', 'Áo Dài Cách Tân Dáng Suông Họa Tiết Sen', 'BOTH', 1450000.00, 190000.00, 800000.00, 'Đũi Tơ Tằm Phối Organza', 'Phom dáng suông nhẹ nhàng không kén vóc dáng, điểm nhấn đóa sen Đồng Tháp vẽ tay thủ công mang vẻ đẹp thanh khiết, dễ ứng dụng cả đi tiệc lẫn dạo xuân.', '/images/products/ao-dai-cach-tan-sen.svg', TRUE),
  (5, 2, 'LV-TD05', 'Áo Phông Trống Đồng Đông Sơn', 'SALE_ONLY', 390000.00, 0.00, 0.00, 'Cotton Organic 260gsm Pha Sợi Tre', 'Họa tiết mặt trời 14 tia và chim Lạc trên Trống Đồng Ngọc Lũ được in lụa nổi sắc nét trên nền vải sợi tre thoáng khí, đưa mỹ thuật Lạc Việt vào nhịp sống hiện đại.', '/images/products/ao-phong-trong-dong.svg', TRUE),
  (6, 2, 'LV-SD06', 'Sơ Mi Đũi Cổ Tàu Nam Bộ', 'SALE_ONLY', 580000.00, 0.00, 0.00, 'Vải Đũi Dệt Thủ Công Nam Cao (Thái Bình)', 'Dệt từ phần sợi tơ thô tự nhiên của làng nghề Nam Cao hơn 400 năm tuổi. Vải càng giặt càng mềm, thấm hút mồ hôi vượt trội dưới khí hậu nhiệt đới Việt Nam.', '/images/products/so-mi-dui-co-tau.svg', TRUE),
  (7, 2, 'LV-CB07', 'Áo Bà Ba Cách Điệu Thêu Tay', 'BOTH', 720000.00, 120000.00, 400000.00, 'Lãnh Mỹ A Phối Lụa Satin Mộc', 'Kết hợp vẻ mộc mạc miền Tây sông nước với cổ xẻ thanh lịch và túi thêu cành trúc. Tôn lên nét duyên dáng, gần gũi nhưng vẫn sang trọng trong sự kiện văn hóa.', '/images/products/ao-ba-ba-theu-tay.svg', TRUE),
  (8, 3, 'LV-VD08', 'Chân Váy Đụp Xếp Ly Tơ Sống', 'BOTH', 690000.00, 110000.00, 350000.00, 'Lanh Thô Dệt Tay & Tơ Sống', 'Cách tân từ chiếc váy đụp duyên dáng Bắc Bộ, thêm dây buộc lụa nhuộm từ vỏ cây sến tạo điểm nhấn eo thon và độ bồng bềnh uyển chuyển theo từng bước chân.', '/images/products/chan-vay-dup.svg', TRUE),
  (9, 3, 'LV-QL09', 'Quần Ống Rộng Lụa Lĩnh', 'SALE_ONLY', 640000.00, 0.00, 0.00, 'Lụa Lĩnh Bưởi Mềm Rũ', 'Kế thừa kỹ thuật dệt lĩnh Trích Sài (Hồ Tây) cho bề mặt mịn mát, độ rũ tự nhiên che khuyết điểm chân và phối hợp hoàn hảo với áo dài, áo bà ba hay sơ mi đũi.', '/images/products/quan-ong-rong-lua-linh.svg', TRUE),
  (10, 4, 'LV-KL10', 'Khăn Lụa Vạn Phúc Họa Tiết Hoa Cúc', 'SALE_ONLY', 420000.00, 0.00, 0.00, 'Lụa Vạn Phúc Hà Đông Se Chỉ Thủ Công', 'Dệt tại làng lụa Vạn Phúc ngàn năm văn hiến với họa tiết hoa cúc trường thọ óng ả dưới ánh nắng, mềm nhẹ nâng niu làn da và là món quà tinh tế đậm bản sắc.', '/images/products/khan-lua-van-phuc.svg', TRUE),
  (11, 4, 'LV-TT11', 'Túi Thổ Cẩm Tây Bắc Đeo Chéo', 'SALE_ONLY', 520000.00, 0.00, 0.00, 'Thổ Cẩm Lanh Chàm & Da Bò Thuộc Mộc', 'Từng đường dệt hình học do đồng bào Thái - H''Mông vùng cao Tây Bắc nhuộm chàm tự nhiên bằng lá rừng, phối quai da bò mộc bền bỉ đồng hành cùng trang phục hiện đại.', '/images/products/tui-tho-cam-tay-bac.svg', TRUE),
  (12, 4, 'LV-ML12', 'Mấn Đội Đầu Nhung The Đính Ngọc Trai', 'RENT_ONLY', 650000.00, 90000.00, 300000.00, 'Nhung The Truyền Thống & Khung Mây Đan', 'Phụ kiện hoàn thiện bộ lễ phục Áo Tấc hoặc Nhật Bình, khung mây nhẹ thoáng giúp giữ phom chuẩn chỉnh khi chụp ảnh suốt nhiều giờ mà không gây nặng đầu.', '/images/products/man-doi-dau-ngoc-trai.svg', TRUE);

INSERT INTO product_variants (id, product_id, sku, color, size, available_qty, rented_qty, laundry_qty, min_stock_alert, body_shape_tags, undertone_tags, qr_token) VALUES
  (1, 1, 'LV-AT01-DO-M', 'Đỏ Son', 'M', 4, 2, 1, 3, 'HOURGLASS,PEAR,RECTANGLE', 'WARM,NEUTRAL', 'QR-LV-AT01-DO-M'),
  (2, 1, 'LV-AT01-DO-L', 'Đỏ Son', 'L', 2, 1, 1, 3, 'HOURGLASS,APPLE,INVERTED_TRIANGLE', 'WARM,NEUTRAL', 'QR-LV-AT01-DO-L'),
  (3, 1, 'LV-AT01-LAM-M', 'Xanh Lam Huế', 'M', 5, 1, 0, 3, 'HOURGLASS,RECTANGLE,PEAR', 'COOL,NEUTRAL', 'QR-LV-AT01-LAM-M'),

  (4, 2, 'LV-NB02-VANG-S', 'Vàng Hoàng Bào', 'S', 3, 1, 1, 3, 'HOURGLASS,PEAR,RECTANGLE', 'WARM', 'QR-LV-NB02-VANG-S'),
  (5, 2, 'LV-NB02-VANG-M', 'Vàng Hoàng Bào', 'M', 4, 2, 0, 3, 'HOURGLASS,PEAR,APPLE', 'WARM,NEUTRAL', 'QR-LV-NB02-VANG-M'),
  (6, 2, 'LV-NB02-HONG-M', 'Hồng Phấn', 'M', 2, 1, 1, 3, 'HOURGLASS,RECTANGLE,INVERTED_TRIANGLE', 'COOL,NEUTRAL', 'QR-LV-NB02-HONG-M'),

  (7, 3, 'LV-NT03-REU-M', 'Xanh Rêu', 'M', 6, 1, 1, 3, 'HOURGLASS,RECTANGLE,PEAR', 'WARM,NEUTRAL', 'QR-LV-NT03-REU-M'),
  (8, 3, 'LV-NT03-REU-L', 'Xanh Rêu', 'L', 5, 1, 0, 3, 'RECTANGLE,INVERTED_TRIANGLE,APPLE', 'WARM,NEUTRAL', 'QR-LV-NT03-REU-L'),
  (9, 3, 'LV-NT03-NGA-S', 'Trắng Ngà', 'S', 4, 0, 1, 3, 'HOURGLASS,PEAR,RECTANGLE', 'COOL,WARM,NEUTRAL', 'QR-LV-NT03-NGA-S'),

  (10, 4, 'LV-AD04-SEN-S', 'Hồng Sen', 'S', 5, 1, 0, 3, 'HOURGLASS,RECTANGLE,PEAR', 'COOL,NEUTRAL', 'QR-LV-AD04-SEN-S'),
  (11, 4, 'LV-AD04-SEN-M', 'Hồng Sen', 'M', 6, 2, 1, 3, 'HOURGLASS,PEAR,APPLE', 'COOL,NEUTRAL', 'QR-LV-AD04-SEN-M'),
  (12, 4, 'LV-AD04-BE-L', 'Be Cát', 'L', 4, 1, 0, 3, 'APPLE,RECTANGLE,PEAR', 'WARM,NEUTRAL', 'QR-LV-AD04-BE-L'),

  (13, 5, 'LV-TD05-DEN-M', 'Đen Than', 'M', 15, 0, 0, 5, 'HOURGLASS,RECTANGLE,INVERTED_TRIANGLE,APPLE', 'COOL,WARM,NEUTRAL', 'QR-LV-TD05-DEN-M'),
  (14, 5, 'LV-TD05-DEN-L', 'Đen Than', 'L', 12, 0, 0, 5, 'RECTANGLE,INVERTED_TRIANGLE,APPLE', 'COOL,WARM,NEUTRAL', 'QR-LV-TD05-DEN-L'),
  (15, 5, 'LV-TD05-KEM-XL', 'Trắng Kem', 'XL', 10, 0, 0, 4, 'RECTANGLE,APPLE,PEAR', 'WARM,NEUTRAL', 'QR-LV-TD05-KEM-XL'),

  (16, 6, 'LV-SD06-NGA-M', 'Trắng Ngà', 'M', 11, 0, 0, 4, 'HOURGLASS,RECTANGLE,INVERTED_TRIANGLE', 'WARM,COOL,NEUTRAL', 'QR-LV-SD06-NGA-M'),
  (17, 6, 'LV-SD06-NGA-L', 'Trắng Ngà', 'L', 9, 0, 0, 4, 'RECTANGLE,INVERTED_TRIANGLE,APPLE', 'WARM,COOL,NEUTRAL', 'QR-LV-SD06-NGA-L'),
  (18, 6, 'LV-SD06-NAU-XL', 'Nâu Đất', 'XL', 7, 0, 0, 3, 'APPLE,RECTANGLE', 'WARM,NEUTRAL', 'QR-LV-SD06-NAU-XL'),

  (19, 7, 'LV-CB07-NAU-S', 'Nâu Trầm', 'S', 6, 1, 0, 3, 'HOURGLASS,PEAR,RECTANGLE', 'WARM,NEUTRAL', 'QR-LV-CB07-NAU-S'),
  (20, 7, 'LV-CB07-NAU-M', 'Nâu Trầm', 'M', 7, 1, 1, 3, 'HOURGLASS,PEAR,APPLE', 'WARM,NEUTRAL', 'QR-LV-CB07-NAU-M'),

  (21, 8, 'LV-VD08-DEN-S', 'Đen Lãnh', 'S', 8, 1, 0, 3, 'PEAR,RECTANGLE,INVERTED_TRIANGLE', 'COOL,WARM,NEUTRAL', 'QR-LV-VD08-DEN-S'),
  (22, 8, 'LV-VD08-DEN-M', 'Đen Lãnh', 'M', 9, 1, 1, 3, 'HOURGLASS,PEAR,INVERTED_TRIANGLE', 'COOL,WARM,NEUTRAL', 'QR-LV-VD08-DEN-M'),

  (23, 9, 'LV-QL09-KEM-M', 'Kem Sữa', 'M', 10, 0, 0, 4, 'HOURGLASS,PEAR,INVERTED_TRIANGLE,RECTANGLE', 'WARM,NEUTRAL', 'QR-LV-QL09-KEM-M'),
  (24, 9, 'LV-QL09-DEN-L', 'Đen Tuyền', 'L', 8, 0, 0, 4, 'PEAR,APPLE,RECTANGLE,HOURGLASS', 'COOL,NEUTRAL', 'QR-LV-QL09-DEN-L'),

  (25, 10, 'LV-KL10-VANG-M', 'Vàng Nghệ', 'M', 14, 0, 0, 4, 'HOURGLASS,PEAR,RECTANGLE,INVERTED_TRIANGLE,APPLE', 'WARM,NEUTRAL', 'QR-LV-KL10-VANG-M'),
  (26, 10, 'LV-KL10-NGOC-M', 'Xanh Ngọc', 'M', 12, 0, 0, 4, 'HOURGLASS,PEAR,RECTANGLE,INVERTED_TRIANGLE,APPLE', 'COOL,NEUTRAL', 'QR-LV-KL10-NGOC-M'),

  (27, 11, 'LV-TT11-CHAM-M', 'Chàm Cổ', 'M', 11, 0, 0, 3, 'HOURGLASS,PEAR,RECTANGLE,INVERTED_TRIANGLE,APPLE', 'COOL,NEUTRAL', 'QR-LV-TT11-CHAM-M'),
  (28, 11, 'LV-TT11-MAN-L', 'Đỏ Mận', 'L', 9, 0, 0, 3, 'HOURGLASS,PEAR,RECTANGLE,INVERTED_TRIANGLE,APPLE', 'WARM,COOL,NEUTRAL', 'QR-LV-TT11-MAN-L'),

  (29, 12, 'LV-ML12-DO-M', 'Đỏ Đô', 'M', 6, 2, 1, 3, 'HOURGLASS,PEAR,RECTANGLE,INVERTED_TRIANGLE,APPLE', 'WARM,COOL,NEUTRAL', 'QR-LV-ML12-DO-M'),
  (30, 12, 'LV-ML12-DONG-M', 'Vàng Đồng', 'M', 5, 1, 0, 3, 'HOURGLASS,PEAR,RECTANGLE,INVERTED_TRIANGLE,APPLE', 'WARM,NEUTRAL', 'QR-LV-ML12-DONG-M');

-- ----------------------------------------------------------------------------
-- 8. Sổ cái tồn kho & Ca POS mẫu
-- ----------------------------------------------------------------------------
INSERT INTO inventory_transactions (variant_id, transaction_type, quantity, performed_by, note) VALUES
  (1, 'STOCK_IN', 7, 3, 'Nhập lô Áo Tấc gấm Bảo Lộc đầu mùa'),
  (1, 'RENT_OUT', 2, 5, 'Xuất cho thuê hợp đồng hoạt động tại quầy & online'),
  (1, 'RETURN_TO_LAUNDRY', 1, 4, 'Nhận đồ trả chuyển xưởng giặt hấp tơ lụa'),
  (13, 'STOCK_IN', 15, 4, 'Nhập kho Áo Phông Trống Đồng Organic');

INSERT INTO pos_shifts (id, staff_id, opened_at, closed_at, opening_cash, closing_cash, system_cash_expected, is_reconciled, reconciled_by) VALUES
  (1, 5, '2026-12-18 08:30:00', '2026-12-18 21:00:00', 2000000.00, 3112500.00, 3112500.00, TRUE, 6),
  (2, 5, '2026-12-19 08:30:00', NULL, 2000000.00, NULL, 2000000.00, FALSE, NULL);

-- ----------------------------------------------------------------------------
-- 9. Đơn hàng bán đứt mẫu (Online & POS)
-- ----------------------------------------------------------------------------
INSERT INTO orders (id, order_code, customer_id, staff_id, shift_id, channel, promotion_code, discount_amount, points_redeemed, total_amount, payment_method, payment_status, order_status, shipping_address, created_at) VALUES
  (1, 'LV-ORD-202601', 9, NULL, NULL, 'ONLINE_WEB', NULL, 0.00, 0, 1850000.00, 'QR_TRANSFER', 'PAID', 'COMPLETED', '128 Phố Huế, Hai Bà Trưng, Hà Nội', '2026-10-12 10:30:00'),
  (2, 'LV-ORD-202602', 9, 5, 1, 'POS_OFFLINE', NULL, 0.00, 175, 1112500.00, 'CASH', 'PAID', 'COMPLETED', 'Nhận tại cửa hàng Lạc Việt Flagship', '2026-12-18 15:45:00'),
  (3, 'LV-ORD-202603', 9, NULL, NULL, 'ONLINE_WEB', NULL, 0.00, 0, 970000.00, 'COD', 'UNPAID', 'SHIPPING', '128 Phố Huế, Hai Bà Trưng, Hà Nội', '2026-12-19 09:00:00'),
  (4, 'LV-ORD-202604', 9, NULL, NULL, 'ONLINE_WEB', NULL, 0.00, 0, 940000.00, 'COD', 'UNPAID', 'PENDING', '25 Lý Thường Kiệt, Hoàn Kiếm, Hà Nội', '2026-12-19 10:30:00');

INSERT INTO order_items (order_id, variant_id, quantity, unit_price) VALUES
  (1, 7, 1, 1850000.00),
  (2, 13, 2, 390000.00),
  (2, 25, 1, 420000.00),
  (3, 16, 1, 580000.00),
  (3, 13, 1, 390000.00),
  (4, 27, 1, 520000.00),
  (4, 25, 1, 420000.00);

-- ----------------------------------------------------------------------------
-- 10. Hợp đồng thuê mẫu (Đã trả, Đang thuê, Quá hạn)
-- ----------------------------------------------------------------------------
INSERT INTO rentals (id, rental_code, customer_id, customer_name, customer_phone, staff_id, channel, start_date, end_date, actual_return_date, promotion_code, discount_amount, points_redeemed, total_rental_fee, total_deposit, deposit_status, penalty_fee, status, shipping_address, created_at) VALUES
  (1, 'LV-RNT-202601', 9, 'Lê Bảo Ngọc', '0903000333', 5, 'POS_OFFLINE', '2026-11-20', '2026-11-22', '2026-11-22', 'KYYEU2026', 240000.00, 12, 714000.00, 2200000.00, 'REFUNDED', 0.00, 'RETURNED', 'Nhận tại cửa hàng', '2026-11-20 09:15:00'),
  (2, 'LV-RNT-202602', 9, 'Lê Bảo Ngọc', '0903000333', NULL, 'ONLINE_WEB', '2026-12-18', '2026-12-21', NULL, 'TETLACVIET', 157500.00, 0, 892500.00, 1500000.00, 'HELD', 0.00, 'ACTIVE', '128 Phố Huế, Hai Bà Trưng, Hà Nội', '2026-12-18 14:20:00'),
  (3, 'LV-RNT-202603', NULL, 'Trần Minh Khôi', '0912888999', 5, 'POS_OFFLINE', '2026-12-15', '2026-12-17', NULL, NULL, 0.00, 0, 700000.00, 1500000.00, 'HELD', 100000.00, 'OVERDUE', 'Nhận tại quầy', '2026-12-15 11:00:00');

INSERT INTO rental_items (rental_id, variant_id, quantity, daily_price, deposit_price, condition_note) VALUES
  (1, 5, 1, 480000.00, 2200000.00, 'Nguyên vẹn, đã hoàn cọc đầy đủ'),
  (2, 1, 1, 350000.00, 1500000.00, 'Đã kiểm tra gấm & khuy đồng trước giao'),
  (3, 1, 1, 350000.00, 1500000.00, 'Quá hạn trả 2 ngày, CSKH đang liên hệ thu hồi');

-- ----------------------------------------------------------------------------
-- 11. Lịch sử điểm thưởng (Cộng/Trừ khớp số dư 180 điểm cho khach@lacviet.vn)
-- ----------------------------------------------------------------------------
INSERT INTO point_transactions (user_id, order_id, rental_id, type, points, description, created_at) VALUES
  (9, 1, NULL, 'EARN', 185, 'Tích điểm đơn Online LV-ORD-202601 (1.850.000đ)', '2026-10-12 10:31:00'),
  (9, 2, NULL, 'REDEEM', 175, 'Đổi 175 điểm giảm 87.500đ đơn POS LV-ORD-202602', '2026-12-18 15:45:10'),
  (9, 2, NULL, 'EARN', 111, 'Tích điểm đơn POS LV-ORD-202602 (1.112.500đ)', '2026-12-18 15:45:20'),
  (9, NULL, 1, 'REDEEM', 12, 'Đổi 12 điểm giảm 6.000đ hợp đồng thuê LV-RNT-202601', '2026-11-20 09:15:10'),
  (9, NULL, 1, 'EARN', 71, 'Tích điểm hoàn tất thuê cổ phục LV-RNT-202601 (714.000đ)', '2026-11-22 17:10:00');

-- ----------------------------------------------------------------------------
-- 12. Vận đơn giao vận (Shipper)
-- ----------------------------------------------------------------------------
INSERT INTO shipments (tracking_code, reference_type, reference_id, shipper_id, recipient_name, recipient_phone, address, cod_amount, is_cod_collected, status) VALUES
  ('LV-TRK-202601', 'ORDER', 3, 8, 'Lê Bảo Ngọc', '0903000333', '128 Phố Huế, Hai Bà Trưng, Hà Nội', 970000.00, FALSE, 'DELIVERING'),
  ('LV-TRK-202602', 'RENTAL_PICKUP', 3, 8, 'Trần Minh Khôi', '0912888999', '45 Kim Mã, Ba Đình, Hà Nội', 100000.00, FALSE, 'WAITING_PICKUP');

-- ----------------------------------------------------------------------------
-- 13. Phiếu Chăm sóc khách hàng (CSKH)
-- ----------------------------------------------------------------------------
INSERT INTO cs_tickets (ticket_code, customer_name, customer_phone, reference_code, category, status, assigned_to, notes) VALUES
  ('LV-CS-202601', 'Lê Bảo Ngọc', '0903000333', 'QR-LV-AD04-SEN-M', 'FITTING_BOOKING', 'OPEN', 7, 'Khách hẹn thử Áo Dài Cách Tân Hoa Sen (Size M) lúc 15:00 ngày 20/12/2026'),
  ('LV-CS-202602', 'Trần Minh Khôi', '0912888999', 'LV-RNT-202603', 'RETURN_REMINDER', 'IN_PROGRESS', 7, 'Nhắc lịch trả Áo Tấc Lạc Hồng đã quá hạn 2 ngày (50.000đ/ngày)');

-- ----------------------------------------------------------------------------
-- 14. Nhật ký AI Stylist & Audit Log mẫu
-- ----------------------------------------------------------------------------
INSERT INTO ai_analysis_logs (user_id, intent, detected_undertone, detected_body_shape, recommended_variant_ids) VALUES
  (9, 'RENT', 'WARM', 'HOURGLASS', JSON_ARRAY(1, 5, 7));

INSERT INTO audit_logs (user_id, action, target_table, target_id, old_value, new_value, ip_address) VALUES
  (1, 'INIT_SYSTEM_SETTINGS', 'system_settings', 'loyalty_earn_rate_vnd', NULL, JSON_OBJECT('setting_value', '10000'), '127.0.0.1'),
  (6, 'RECONCILE_POS_SHIFT', 'pos_shifts', '1', JSON_OBJECT('is_reconciled', false), JSON_OBJECT('is_reconciled', true, 'closing_cash', 3112500), '127.0.0.1');
