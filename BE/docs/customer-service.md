# Service customer (khách hàng)

Quản lý hồ sơ khách mua hàng, phân loại khách và xuất Excel. Chạy trong app monolith `BE/services/standalone` (một tiến trình, một cổng); bảng nằm trong database MariaDB chung, schema Prisma ở `BE/packages/database/prisma/schema/customer.prisma`. **Chỉ ADMIN xem và xuất dữ liệu khách; CTV không bao giờ thấy.**

## 1. API

Tiền tố `/api`, JWT như các module khác.

| Nhóm | Endpoint | Quyền |
|---|---|---|
| Cổng | `CUSTOMER_PORT.upsert`, `CUSTOMER_PORT.contact` | gọi trong tiến trình (ordering dùng), không có HTTP |
| Admin | `GET /customers` | ADMIN |
| Admin | `GET /customers/:id` (kèm 10 đơn gần nhất) | ADMIN |
| Admin | `PATCH /customers/:id` (tên, email, địa chỉ) | ADMIN |
| Admin | `POST /customers/:id/consent` `{consent: boolean}` | ADMIN |
| Admin | `GET /customers/export` (file `.xlsx`) | ADMIN |
| Admin | `GET /customers/export-logs` | ADMIN |
| Admin | `GET /customer-settings`, `PATCH /customer-settings/:key` | ADMIN |

`GET /customers`: `q` (SĐT ở mọi dạng viết, một phần SĐT, tên, email), `tier` (`NEW|RETURNING|VIP`), `activity` (`NONE|ACTIVE|AT_RISK|CHURNED`), `filter[province|firstAffiliateId|firstChannelCode|marketingConsent|createdAt]`, `sort` (`createdAt`, `fullName`, `province`, `totalSpent`, `validOrders`, `lastOrderAt`, thêm `-` để giảm dần), `page`, `pageSize`.

## 2. Quy tắc nghiệp vụ

- **Một khách = một SĐT chuẩn hóa (+84…)**. Upsert an toàn khi hai đơn đến cùng lúc (tạo, nếu trùng thì chuyển sang cập nhật).
- **Nguồn đầu tiên** (`firstAffiliateId`, `firstChannelCode`) chỉ ghi khi tạo, không bao giờ bị đơn sau ghi đè.
- Đơn sau cập nhật tên và địa chỉ mới nhất, chỉ ghi trường có gửi (không xóa email cũ).
- **Đồng ý nhận tư vấn**: tick lần đầu thì ghi `consentAt`. Không tick ở đơn sau **không** rút lại đồng ý. Chỉ admin rút bằng `/consent` (`consent:false` giữ `consentAt`, ghi `consentWithdrawnAt`).
- **Phân loại tính lúc truy vấn**, không lưu cột:
  - `tier`: `VIP` nếu số đơn ≥ `segment.vip_min_orders` hoặc tổng chi ≥ `segment.vip_min_spend`; `RETURNING` nếu số đơn ≥ `segment.returning_min_orders`; còn lại `NEW`.
  - `activity` theo ngày từ đơn gần nhất: chưa có đơn là `NONE`, ≤ `activity.active_days` là `ACTIVE`, ≤ `activity.at_risk_days` là `AT_RISK`, quá đó là `CHURNED`.
  - Số liệu đơn lấy từ ordering qua `ORDERS_PORT.customerOrderStats` (đơn `CANCELLED`/`RETURNED` không tính), vì không join chéo bảng miền khác.
- Ngưỡng nằm ở bảng `customer_settings` (cache 30 giây, xóa khi cập nhật; bộ ngưỡng mới được kiểm tra hợp lệ trước khi lưu). Giá trị mặc định (5 ngưỡng) được nạp bằng migration `init` (`INSERT IGNORE`) (không ghi đè nếu đã có), nên database mới chỉ áp migration vẫn dùng được; thiếu ngưỡng thì dịch vụ báo lỗi thay vì phân loại bằng số tự đoán.

## 3. Hiệu năng danh sách

- Không lọc/sắp xếp theo thống kê: phân trang ở DB, chỉ hỏi ordering thống kê cho khách của trang đó.
- Lọc `tier`/`activity` hoặc sắp xếp theo `totalSpent|validOrders|lastOrderAt`: xử lý trong bộ nhớ, tối đa **10.000 khách** (vượt thì báo lỗi nghiệp vụ, cần thu hẹp bộ lọc). Xuất Excel cũng bị giới hạn này.

## 4. Xuất Excel

- 16 cột (họ tên, SĐT dạng chữ, địa chỉ, nguồn, đồng ý, số đơn, tổng chi, phân loại…), giờ Việt Nam.
- Chống chèn công thức: ô bắt đầu bằng `= + - @` hoặc tab/xuống dòng được thêm dấu `'` (trừ SĐT).
- Mỗi lần xuất thành công ghi một dòng `export_logs` (admin, bộ lọc, số dòng, định dạng). **Lỗi thì không ghi log.**
- Header trả về: `X-Row-Count`, `X-Stats-Available`.

## 5. Khi không lấy được thống kê đơn

Nếu `ORDERS_PORT` báo lỗi, danh sách, chi tiết và xuất Excel vẫn chạy nhưng không có thống kê (`statsAvailable:false`, `orders/tier/activity = null`). Lọc hoặc sắp xếp theo phân loại trả 503 `SERVICE_UNAVAILABLE`.

## 6. Cấu hình

| Biến | Mặc định | Ghi chú |
|---|---|---|
| `DATABASE_URL` | bắt buộc | Database MariaDB chung của cả app (một biến cho mọi module) |
| `RABBITMQ_URL` | bắt buộc | `memory://` = bus sự kiện trong tiến trình (hosting); `amqp://...` = RabbitMQ |
| `JWT_PUBLIC_KEY` | bắt buộc | Khóa công khai RSA (PEM hoặc base64) của cặp khóa do `pnpm jwt:keygen` sinh; service này chỉ kiểm tra token |
| `CORS_ORIGINS` | `http://localhost:5173` | |
| `OUTBOX_RELAY_ENABLED` | `true` | |

## 7. Chạy và kiểm thử

```powershell
pnpm db:up; pnpm db:migrate; pnpm db:seed          # MariaDB Docker (127.0.0.1:3307), bảng, dữ liệu mẫu
pnpm --filter @phucvi/standalone start             # cả app (6 miền) tại http://localhost:3000/api
pnpm --filter @phucvi/customer test                # unit
pnpm --filter @phucvi/customer test:integration    # cần MariaDB Docker; database phucvi_test đã migrate
```

Test tích hợp thay ordering bằng cổng giả gọi máy chủ HTTP trong tiến trình (`withHttpPorts` của `shared-library/ports/testing`), để thử cả nhánh lỗi. Luồng xuyên module thật (đặt đơn tạo khách, hủy đơn) có ở `BE/services/standalone/test/monolith.int.test.ts`.

## 8. Giới hạn hiện tại

- Phân loại theo bộ nhớ giới hạn 10.000 khách; lớn hơn cần cache thống kê hoặc đồng bộ qua sự kiện.
- Chỉ xuất `.xlsx`, chưa xuất nền (job) cho tập rất lớn.
- Chưa có xóa khách hay gộp khách trùng.
