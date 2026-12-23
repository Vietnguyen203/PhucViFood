# Gateway (middleware của app monolith)

Thư mục `BE/services/gateway` không còn chạy thành tiến trình riêng. App monolith `BE/services/standalone` gắn phần gateway thành middleware Express (`standalone/src/gateway-middleware.ts`), dùng lại mã ở `gateway/src` (cấu hình, giới hạn tốc độ, lấy IP thật, kiểm tra đường dẫn). Không còn proxy HTTP và bảng định tuyến: mọi route của 6 module nằm trong cùng một app NestJS, tiền tố `/api`, một cổng (mặc định 3000).

Thư mục này còn chứa **watchdog** (`src/watchdog`), chạy thành container riêng trong Docker Compose.

## 1. Middleware làm gì

Theo thứ tự với mỗi yêu cầu:
1. Tắt `X-Powered-By`, bật CORS theo `CORS_ORIGINS` (một chỗ cho cả app).
2. Chuẩn hóa đường dẫn trên hosting (Passenger/LiteSpeed): `/robots.txt`, `/sitemap.xml` chuyển vào `/api/public/seo/...`; đường dẫn thiếu tiền tố `/api` được thêm lại.
3. Bỏ qua `/api/health*` (để kiểm tra sức khỏe không bị giới hạn tốc độ).
4. Đường dẫn dùng `..`, `//`, `%2e`, `%2f`, `\` trả `400` (`isSafePath`).
5. Giới hạn tốc độ theo IP (mục 2).
6. Ghi log mỗi yêu cầu: mã yêu cầu, phương thức, đường dẫn, mã trả về, thời gian. **Không ghi query string** (có thể chứa SĐT/email khi tìm kiếm). Lỗi 5xx ghi mức cảnh báo.

Không xác thực JWT ở đây: mỗi module tự xác thực và phân quyền (mặc định từ chối).

Health của app (`standalone/src/monolith.module.ts`): `GET /api/health` (còn sống) và `GET /api/health/services` (kiểm tra database và số sự kiện outbox kẹt `stuckEvents`, tức chưa gửi được sau 5 lần thử: `ok` với HTTP 200, hoặc `degraded` với HTTP 503). Cron trên hosting và watchdog gọi `/api/health/services`.

## 2. Giới hạn tốc độ

Theo IP, cửa sổ 1 phút, lưu trong bộ nhớ của tiến trình. Mỗi yêu cầu tính vào mọi luật khớp; bị chặn thì trả `429 TOO_MANY_REQUESTS` kèm `Retry-After`. Phản hồi có `X-RateLimit-Limit` và `X-RateLimit-Remaining` của luật chặt nhất.

| Luật | Áp cho | Mặc định/phút | Biến |
|---|---|---|---|
| chung | mọi yêu cầu `/api` | 300 | `RATE_LIMIT_PER_MIN` |
| `auth` | `POST /auth/login`, `/auth/register`, `/auth/register-customer`, `/auth/refresh`, `/auth/forgot-password`, `/auth/reset-password` | 20 | `RATE_LIMIT_AUTH_PER_MIN` |
| `public-write` | `POST /public/orders`, `/public/referrals/click`, `/public/consultation-requests`, `/public/tracking/*` | 30 | `RATE_LIMIT_PUBLIC_WRITE_PER_MIN` |

**IP thật:** mặc định (`TRUST_PROXY_HOPS=0`) dùng địa chỉ kết nối trực tiếp và **bỏ qua** `X-Forwarded-For` (client tự khai được). Đứng sau một proxy (Caddy ở Docker, LiteSpeed ở hosting) thì đặt `TRUST_PROXY_HOPS=1`, nếu không mọi người dùng chung một IP và bị chặn chung. Đặt cao hơn số proxy thật thì client giả được IP để né giới hạn.

## 3. Cấu hình

| Biến | Mặc định | Ghi chú |
|---|---|---|
| `GATEWAY_PORT` (hoặc `STANDALONE_PORT`) | 3000 | Cổng của app khi chạy ở máy/Docker; trên hosting Passenger tự cấp |
| `CORS_ORIGINS` | `http://localhost:5173` | Cách nhau bằng dấu phẩy |
| `TRUST_PROXY_HOPS` | 0 | Xem mục 2 |
| `RATE_LIMIT_ENABLED` | `true` | `false` để tắt |
| `RATE_LIMIT_*_PER_MIN` | xem mục 2 | |

## 4. Kiểm thử

```powershell
pnpm --filter @phucvi/gateway test       # giới hạn tốc độ, IP thật, isSafePath, watchdog (và e2e của proxy cũ)
pnpm --filter @phucvi/standalone test    # app monolith: không trùng route, không còn /api/internal, health, chặn đường dẫn độc hại
```

## 5. Giới hạn hiện tại

- Giới hạn tốc độ lưu trong bộ nhớ: chạy nhiều tiến trình thì mỗi tiến trình đếm riêng; khởi động lại thì đếm lại. Cần Redis nếu mở rộng.
- Tính theo từng IP đầy đủ, chưa gom IPv6 theo dải /64.
- Chưa có TLS (Caddy ở Docker, hosting lo phần HTTPS).
- `src/proxy/` (và test e2e của nó) còn mã proxy cũ; app monolith chỉ dùng `sendError`, `isSafePath`, `clientIp` trong đó.
