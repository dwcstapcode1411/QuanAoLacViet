# Quần Áo Lạc Việt — Hệ Thống Bán Lẻ & Cho Thuê Thời Trang Đa Kênh

Hệ thống Full-stack (Website trực tuyến + Quầy POS cửa hàng + Kiosk phòng thử đồ) dành cho thương hiệu **Quần Áo Lạc Việt**, kết hợp **Bán Lẻ & Cho Thuê Trang Phục Việt**, **Thẻ Thành Viên QR Tích Điểm**, **Ưu Đãi Ngày Lễ Đặc Biệt**, **Trợ lý AI Stylist (Gemini Vision)** xử lý ảnh tức thì trong RAM, và **Kiến trúc Phân quyền 9 Vai trò**.

---

## 1. Kiến trúc & Điểm nổi bật

- **Frontend (`frontend/`)**: Next.js 14 (App Router), Tailwind CSS, Lucide Icons, tạo mã QR (`qrcode`). Thiết kế bảng màu di sản Việt (`#8B261D` đỏ son trầm, `#C59B27` vàng đồng, `#FAF7F2` giấy dó, `#1F2937` mực than chì).
  - **Cửa hàng Khách hàng**: `/` (Trang chủ + Banner ưu đãi lễ), `/products/[id]`, `/qr/[token]` (Quét mác áo di động tại shop), `/cart` (Thanh toán Mua & Thuê + đổi điểm), `/profile` & `/member` (Thẻ thành viên QR Đồng/Bạc/Vàng), `/tracking` (Tra cứu hành trình giao vận).
  - **AI Stylist & Kiosk**: `/stylist` (`/ai-stylist`) và `/kiosk` (Tablet Kiosk phòng thử đồ tối ưu cảm ứng, ẩn menu, tự đếm ngược 60 giây làm mới phiên).
  - **Phân hệ Nội bộ & Quản trị (`/workspace`)**: `/pos` (Thu ngân + Ca làm việc + Đồng bộ ngoại tuyến), `/warehouse` (Đóng gói, Giặt hấp sau thuê, Nhập kho), `/shipper` (`/logistics`, thu hộ COD), `/owner` (Dashboard Chủ shop + Quản lý khuyến mãi), `/inventory` (Quản lý kho toàn diện + Kiểm kê), `/accounting` (Đối soát ca POS, COD, Tiền cọc, Xuất CSV), `/cs` (Nhắc hạn trả & Ticket CSKH), `/admin` (Phân quyền 9 vai trò, tham số hệ thống, nhật ký kiểm toán, sao lưu JSON 22 bảng).
- **Backend (`backend/`)**: Node.js, Express, TypeScript, `mysql2/promise`, `@google/genai`, `multer` (`memoryStorage`), `bcryptjs`, `jsonwebtoken`. Hỗ trợ song song Docker/Local MySQL (`DB_HOST`, `DB_PORT`,...) và Cloud MySQL qua `DATABASE_URL` (tự động cấu hình SSL cho Aiven / Railway).
- **Database (`database/`)**: MySQL 8.0 (`InnoDB`, `utf8mb4_unicode_ci`), gồm `database/schema.sql` (22 bảng chuẩn hóa PK/FK/INDEX) và `database/seed_data.sql`.

---

## 2. Khởi chạy bằng Docker Compose (1 lệnh)

Yêu cầu: Đã cài Docker Desktop (hoặc Docker Engine + Compose v2).

1. Kiểm tra hoặc cấu hình khóa AI trong `backend/.env` (nếu thiếu `GEMINI_API_KEY`, AI Stylist tự chuyển sang chế độ tính theo số đo BMI).
2. Chạy toàn bộ 3 dịch vụ (`mysql`, `backend`, `frontend`):

```bash
docker compose down -v
docker compose up --build -d
```

Sau khi container `lac-viet-mysql` chuyển sang `healthy` và nạp xong dữ liệu:
- **Website & Phân hệ quản trị**: http://localhost:3000
- **Tablet Kiosk tại cửa hàng**: http://localhost:3000/kiosk
- **Backend Healthcheck API**: http://localhost:5000/api/health
- **MySQL 8.0 (Docker cổng host)**: `127.0.0.1:3307` (`root` / `Muanha2026!` / DB `lac_viet_smart_retail`)

---

## 3. Phân quyền 9 Vai trò Hệ thống

| Vai trò (`roles.code`) | Đường dẫn sau đăng nhập | Nghiệp vụ chính |
| :--- | :--- | :--- |
| `ADMIN` | `/admin` | Quản trị 9 vai trò, cấu hình tham số, nhật ký kiểm toán, sao lưu JSON 22 bảng |
| `SHOP_MANAGER` | `/owner` | Dashboard Chủ shop (3 nguồn doanh thu), Top sản phẩm, Quản lý ưu đãi lễ |
| `INVENTORY_MANAGER` | `/inventory` | Quản lý tồn kho 3 trạng thái, cảnh báo định mức, kiểm kê, sửa giá |
| `WAREHOUSE_STAFF` | `/warehouse` | Đóng gói đơn trực tuyến tạo vận đơn, xác nhận hoàn tất giặt hấp, nhập kho |
| `SALES_STAFF` | `/pos` | Mở/chốt ca POS, tra cứu thẻ, Bán/Thuê tại quầy, hàng đợi ngoại tuyến, trả đồ |
| `ACCOUNTANT` | `/accounting` | Tổng hợp dòng tiền, đối soát tiền mặt ca POS, đối soát COD, xuất CSV |
| `CS_STAFF` | `/cs` | Cảnh báo đơn thuê sắp/quá hạn trả đồ, nhắc lịch, xử lý Ticket CSKH |
| `SHIPPER` | `/shipper` | Nhận đơn, giao hàng, xác nhận thu COD & báo lỗi |
| `CUSTOMER` | `/profile` | Thẻ thành viên QR, mua/thuê, AI Stylist |

---

## 4. Bảng 4 Mã Ưu Đãi Ngày Lễ Đặc Biệt

| Mã ưu đãi (`code`) | Tên chiến dịch | Loại & Mức giảm | Đơn tối thiểu | Phạm vi áp dụng |
| :--- | :--- | :--- | ---: | :--- |
| `TETLACVIET` | Du Xuân Cổ Phục — Tết Cổ Truyền | Giảm `15%` | `500.000đ` | `ALL` (Mua & Thuê) |
| `GIOTO103` | Về Nguồn Đất Tổ — Giỗ Tổ Hùng Vương | Giảm `100.000đ` | `600.000đ` | `ALL` (Mua & Thuê) |
| `QUOCKHANH29` | Tự Hào Sắc Việt — Quốc Khánh 2/9 | Giảm `20%` | `800.000đ` | `SALE` (Chỉ mua hàng) |
| `KYYEU2026` | Thanh Xuân Rực Rỡ — Mùa Kỷ Yếu HSSV | Giảm `25%` | `300.000đ` | `RENTAL` (Chỉ cho thuê) |

---

## 5. Kết nối MySQL Workbench & Xuất Sơ Đồ EER Diagram

1. Mở **MySQL Workbench** → tạo kết nối mới (`+`):
   - **Hostname**: `127.0.0.1`
   - **Port**: `3307` (nếu dùng MySQL Docker) hoặc `3306` (nếu dùng MySQL cài trực tiếp trên Windows)
   - **Username**: `root` • **Password**: `Muanha2026!`
   - **Default Schema**: `lac_viet_smart_retail`
2. (Tùy chọn nếu chưa chạy Docker) Mở menu **File → Open SQL Script...** chạy lần lượt [database/schema.sql](database/schema.sql) và [database/seed_data.sql](database/seed_data.sql).
3. Xuất sơ đồ **EER Diagram**:
   - Trên thanh menu chọn **Database → Reverse Engineer...** (`Ctrl + R`).
   - Chọn kết nối vừa tạo → Next → tích chọn schema `lac_viet_smart_retail` → Next → Execute.
   - MySQL Workbench sẽ tự động vẽ đầy đủ **22 bảng** cùng toàn bộ quan hệ Khóa chính / Khóa ngoại (`PRIMARY KEY` / `FOREIGN KEY`).

---

## 6. Hướng dẫn Deploy lên Cloud (Aiven/Railway MySQL + Render + Vercel)

### Bước 1: Tạo Cloud MySQL & Nạp Dữ Liệu (`npm run db:seed`)
- Tạo dịch vụ MySQL 8.0 trên **Aiven** hoặc **Railway**, sao chép chuỗi kết nối dạng:
  `mysql://user:password@host:port/defaultdb?ssl-mode=REQUIRED`
- Trên máy cục bộ (hoặc shell backend), cấu hình `DATABASE_URL` trong `backend/.env` và chạy lệnh nạp nhanh 22 bảng + dữ liệu mẫu:

```bash
cd backend
npm install
# Đặt DATABASE_URL và DB_SSL=true trong .env rồi chạy:
npm run db:seed
```
*(Script `src/scripts/seed.ts` tự động điều chỉnh tên database đích theo `DATABASE_URL` và bật SSL tự động cho Cloud DB).*

### Bước 2: Deploy Backend lên Render (Web Service)
- Kết nối repo, chọn Root Directory: `backend` (hoặc đảm bảo giữ nguyên cấu trúc repo gốc nếu dùng `npm run db:seed`).
- **Build Command**: `npm install && npm run build`
- **Start Command**: `npm run start`
- **Biến môi trường (Environment Variables)**:
  - `PORT`: `5000`
  - `DATABASE_URL`: `<Chuỗi kết nối MySQL Cloud kèm ?ssl-mode=REQUIRED>`
  - `DB_SSL`: `true`
  - `JWT_SECRET`: `<Chuỗi bí mật JWT dài tối thiểu 32 ký tự>`
  - `CORS_ORIGIN`: `https://<domain-vercel-cua-ban>.vercel.app`
  - `GEMINI_API_KEY`: `<API Key Google Gemini từ Google AI Studio>`
  - `GEMINI_MODEL`: `gemini-2.5-flash`

### Bước 3: Deploy Frontend lên Vercel
- Import repo lên **Vercel**, chọn **Root Directory**: `frontend`.
- **Framework Preset**: Next.js (Build Command: `npm run build`).
- **Biến môi trường**:
  - `INTERNAL_API_URL`: `https://<backend-service-cua-ban>.onrender.com` *(được dùng bởi `next.config.mjs` để proxy toàn bộ `/api/*` sang Backend, tránh lỗi CORS và giữ đường dẫn API thống nhất)*.
