# Service tracking (theo dõi lượt bấm và tương tác)

Ghi lại hành vi của người xem đến từ link của CTV để CTV xem thống kê. **Chỉ để thống kê, không dùng để tính tiền** (hoa hồng nằm ở module affiliate, tính từ đơn thật). Chạy trong app monolith `BE/services/standalone` (một tiến trình, một cổng); bảng nằm trong database MariaDB chung, schema Prisma ở `BE/packages/database/prisma/schema/tracking.prisma`. Không có outbox/inbox.

## 1. Phân chia với affiliate

| Việc | Module |
|---|---|
| Mã giới thiệu, link theo kênh, thời hạn cookie, quyết định đơn thuộc CTV nào | **affiliate** |
| Ghi lượt bấm, ghi tương tác, thống kê | **tracking** |

Tracking không có bảng CTV: nó lưu `affiliate_id`, `link_id` (UUID, không khóa ngoại) và hỏi affiliate qua `AFFILIATE_PORT` khi cần:

| Hàm | Khi nào |
|---|---|
| `referralContext({code, channel?})` | Mỗi lượt bấm và sự kiện, để biết mã có dùng được không, link nào, cookie bao nhiêu ngày |
| `byUser(userId)` | Xem thống kê: tài khoản đăng nhập là CTV nào |

Kết quả tra mã được **nhớ tạm trong bộ nhớ**: 60 giây nếu hợp lệ, 10 giây nếu không (CTV vừa được duyệt không phải chờ lâu).

## 2. API

Đường dẫn công khai giữ nguyên như trước khi tách, FE không phải đổi gì (qua gateway).

| Method | Đường dẫn | Quyền | Mô tả |
|---|---|---|---|
| POST | `/public/referrals/click` | công khai | Ghi lượt bấm link `/r/{mã}?c={kênh}`. Trả `{valid:false}` hoặc `{valid:true, visitorId, cookie:{code, channelCode, clickedAt, maxAgeDays}}`; web lưu cookie (bấm sau ghi đè cookie cũ: link bấm sau cùng thắng) |
| POST | `/public/tracking/events` | công khai | Ghi tương tác `PRODUCT_VIEW`, `ADD_TO_CART`, `CHECKOUT_START`. Trả `{recorded}` |
| GET | `/me/stats?from=&to=` | AFFILIATE | Lượt bấm, người xem duy nhất, sự kiện theo kênh; mặc định 30 ngày, tối đa 366 ngày |

Cookie do tracking cấp được dùng nguyên vẹn khi đặt hàng: ordering gửi nó cho affiliate (`AFFILIATE_PORT.resolveAttribution`) để quyết định hoa hồng.

## 3. Khi tra cứu affiliate lỗi

`AFFILIATE_PORT` báo lỗi (vd database lỗi) thì:

| API | Hành vi | Lý do |
|---|---|---|
| click | `503 SERVICE_UNAVAILABLE`, không ghi | Không xác nhận được mã thì không cấp được cookie hợp lệ; web thử lại được |
| sự kiện | `200 {recorded:false}`, ghi log cảnh báo | Chỉ là thống kê, không được làm hỏng việc mua hàng |
| thống kê | `503` | Không biết tài khoản là CTV nào |


## 4. Dữ liệu

`referral_clicks` (affiliate, link, kênh, visitor, trang đích, user agent) và `tracking_events` (affiliate, visitor, kênh, loại lưu `SMALLINT` + CHECK, sản phẩm). Hai bảng tăng nhanh, chưa partition (nên partition theo tháng hoặc dọn dữ liệu cũ khi lớn). Vì không phát sự kiện nên không có bảng outbox.

## 5. Cấu hình

| Biến | Mặc định | Ghi chú |
|---|---|---|
| `DATABASE_URL` | bắt buộc | Database MariaDB chung của cả app |
| `JWT_PUBLIC_KEY` | bắt buộc | Khóa công khai RSA (PEM hoặc base64) của cặp khóa do `pnpm jwt:keygen` sinh; service này chỉ kiểm tra token |
| `CORS_ORIGINS` | `http://localhost:5173` | |

## 6. Chạy và kiểm thử

```powershell
pnpm db:up; pnpm db:migrate; pnpm db:seed          # MariaDB Docker (127.0.0.1:3307), bảng, dữ liệu mẫu
pnpm --filter @phucvi/standalone start             # cả app (6 miền) tại http://localhost:3000/api
pnpm --filter @phucvi/tracking test                # unit
pnpm --filter @phucvi/tracking test:integration    # cần MariaDB Docker; database phucvi_test đã migrate
```

## 7. Giới hạn hiện tại

- Bộ nhớ tạm tra mã nằm trong từng tiến trình, tối đa 5.000 mục.
- Mỗi lượt bấm/sự kiện mới của một mã chưa nhớ tạm đều gọi affiliate; lượng lớn cần giới hạn ở middleware gateway (đã có) hoặc cho affiliate phát sự kiện thay đổi trạng thái CTV để tracking tự làm mới.
- Không dedupe sự kiện lặp (cùng người xem, cùng sản phẩm, cùng loại).
- `ip_hash` có cột nhưng chưa ghi.
