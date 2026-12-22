# Service user (đăng nhập JWT)

Thư mục: `BE/services/user` (gói `@phucvi/user`). Quản lý tài khoản đăng nhập và cấp token. Chạy trong app monolith `BE/services/standalone` (một tiến trình, một cổng); bảng nằm trong database MariaDB chung, schema Prisma ở `BE/packages/database/prisma/schema/user.prisma`.

## 1. API

Tiền tố `/api`. Mặc định **mọi route đều cần JWT**, trừ route đánh dấu công khai.

| Method | Đường dẫn | Quyền | Mô tả |
|---|---|---|---|
| POST | `/auth/register` | Công khai | Đăng ký để làm CTV: tạo tài khoản **khách** (vai trò `CUSTOMER`), trả luôn cặp token. Người dùng điền phiếu hồ sơ CTV ở service affiliate; admin duyệt (sự kiện `affiliate.affiliate.status_changed` PENDING → ACTIVE) thì user service đổi vai trò sang `AFFILIATE`, thu hồi các phiên cũ và gửi thư báo đăng nhập lại; bị từ chối thì gửi thư báo, giữ vai trò khách. Mỗi sự kiện xử lý một lần (bảng `user_inbox_events`, queue `USER_EVENT_QUEUE`) |
| POST | `/auth/register-customer` | Công khai | Khách mua hàng đăng ký tài khoản (vai trò `CUSTOMER` cố định; không nhận `role` từ client). Cần `email`, `password` (theo chính sách chung), `fullName` (2-100 ký tự); trả luôn cặp token. Email trùng 409 |
| POST | `/auth/forgot-password` | Công khai | Quên mật khẩu: nhận `email`, luôn trả 202 `{ sent: true }` dù có tài khoản hay không (không lộ email đã đăng ký). Có tài khoản đang hoạt động thì gửi thư kèm liên kết `{PUBLIC_BASE_URL}/reset-password?token=...` (token ngẫu nhiên 256 bit, chỉ lưu băm SHA-256, hiệu lực `PASSWORD_RESET_TTL_MINUTES` mặc định 60 phút, dùng một lần). Tối đa `PASSWORD_RESET_MAX_PER_HOUR` (3) thư mỗi tài khoản mỗi giờ, quá thì vẫn trả 202 nhưng không gửi |
| POST | `/auth/reset-password` | Công khai | Đặt mật khẩu mới bằng `token` trong thư và `newPassword` (theo chính sách chung). Token sai, hết hạn hoặc đã dùng trả 400 chung một lỗi. Thành công: mọi phiên đăng nhập bị thu hồi, các thư cũ vô hiệu, gỡ khóa đăng nhập sai; không tự đăng nhập |
| PATCH | `/auth/me` | Đã đăng nhập | Đổi họ tên hiển thị (`fullName`) của chính mình |
| POST | `/auth/login` | Công khai | Đăng nhập bằng email và mật khẩu |
| POST | `/auth/refresh` | Công khai | Đổi refresh token lấy cặp token mới (xoay vòng) |
| POST | `/auth/logout` | Công khai | Thu hồi phiên của refresh token gửi lên |
| POST | `/auth/logout-all` | Đã đăng nhập | Thu hồi mọi phiên của người dùng |
| GET | `/auth/me` | Đã đăng nhập | Thông tin người dùng hiện tại |
| POST | `/auth/change-password` | Đã đăng nhập | Đổi mật khẩu, thu hồi phiên cũ, cấp token mới |
| GET | `/users`, `/users/:id` | ADMIN | Danh sách (phân trang, `q`, `filter[role]`, `filter[status]`, `sort`) và chi tiết |
| POST | `/users` | ADMIN | Tạo tài khoản (kể cả ADMIN) |
| POST | `/users/:id/reset-password` | ADMIN | Đặt lại mật khẩu người khác (`newPassword` theo chính sách chung): thu hồi mọi phiên, gỡ khóa đăng nhập sai. Không dùng cho chính mình (422, dùng `/auth/change-password`) |
| PATCH | `/users/:id` | ADMIN | Đổi `role` hoặc `status` (ACTIVE, DISABLED) |
| GET | `/health` | Công khai | Healthcheck |

Không có route xóa cứng người dùng: vô hiệu hóa bằng `PATCH status=DISABLED` để các module khác vẫn tham chiếu được `user_id`.

Đăng nhập thành công trả:
```json
{ "success": true, "data": {
  "user": { "id": "...", "email": "...", "role": "ADMIN", "status": "ACTIVE", "createdAt": "...", "lastLoginAt": "..." },
  "accessToken": "<JWT>", "refreshToken": "<chuỗi ngẫu nhiên>", "tokenType": "Bearer", "expiresIn": 900 } }
```
Gọi API: `Authorization: Bearer <accessToken>`. Định dạng lỗi và phân trang theo khung chung (xem `shared-library.md`).

## 2. Mô hình token

| | Access token | Refresh token |
|---|---|---|
| Dạng | JWT RS256 (`sub`, `email`, `role`, `iss`, `exp`) | Chuỗi ngẫu nhiên 48 byte, không phải JWT |
| Hạn mặc định | 15 phút | 30 ngày |
| Lưu ở server | Không (stateless) | Chỉ lưu **băm SHA-256** trong `user.refresh_tokens` |
| Dùng để | Gọi API, các service tự kiểm tra bằng khóa chung | Chỉ để đổi lấy cặp mới |

- **Xoay vòng**: mỗi lần refresh thu hồi token cũ và cấp token mới cùng một `family_id`.
- **Phát hiện dùng lại**: dùng lại refresh token đã thu hồi (nghi bị đánh cắp) thì thu hồi **cả family**, buộc đăng nhập lại và ghi cảnh báo vào log. Hai yêu cầu refresh song song cùng một token thì chỉ một thắng; yêu cầu còn lại bị coi là dùng lại. Hệ quả: người dùng mở hai tab và refresh cùng lúc có thể bị đăng xuất.
- Đổi mật khẩu, `logout-all`, vô hiệu hóa hay đổi vai trò người dùng đều thu hồi mọi refresh token.
- Access token đã phát vẫn dùng được đến khi hết hạn (tối đa 15 phút), nhưng `/auth/me` kiểm tra lại trạng thái tài khoản nên người bị khóa không lấy được thông tin. Các module khác chỉ kiểm tra chữ ký, nên quyền cũ có thể còn tối đa 15 phút sau khi đổi vai trò.

## 3. Các biện pháp bảo mật

- Mật khẩu băm bằng bcrypt (cost 12). Chính sách: từ 8 ký tự, tối đa 72 byte (giới hạn của bcrypt, từ chối thay vì âm thầm cắt), có chữ cái và chữ số.
- Sai email và sai mật khẩu cho **cùng một thông báo**; email không tồn tại vẫn tốn thời gian so khớp băm giả, để không lộ email nào có tài khoản.
- Nhập sai 5 lần liên tiếp thì khóa 15 phút (HTTP 429). Bộ đếm tăng nguyên tử nên các lần thử song song không né được giới hạn.
- Trạng thái `DISABLED` chỉ lộ (HTTP 403) sau khi nhập đúng mật khẩu.
- Chỉ chấp nhận thuật toán RS256 và đúng `issuer`; chặn `alg: none` và tấn công đổi thuật toán. Khóa RSA từ 2048 bit; thiếu khóa, khóa không đọc được hoặc khóa riêng không khớp khóa công khai thì service không khởi động.
- **Bất đối xứng**: chỉ user service giữ khóa riêng (`JWT_PRIVATE_KEY`) và ký token; các module khác chỉ dùng khóa công khai (`JWT_PUBLIC_KEY`). Khóa công khai của user service tự suy ra từ khóa riêng.
- DTO từ chối trường lạ, nên không thể tự đăng ký làm ADMIN bằng cách gửi thêm `role`.
- Không bao giờ trả băm mật khẩu hay trạng thái khóa nội bộ ra API.
- Không thể vô hiệu hóa hoặc hạ quyền quản trị viên đang hoạt động cuối cùng.
- Đăng ký, tạo người dùng ghi sự kiện `user.user.created` vào outbox cùng transaction (service affiliate sẽ dùng để tạo hồ sơ CTV chờ duyệt).
- Thư báo cho CTV (service này giữ email): nghe `affiliate.affiliate.status_changed` (được duyệt / bị từ chối), `commission.payout.paid` (đã chuyển hoa hồng: đợt chi của CTV hoặc kỳ của team, kèm số tiền, khoản đã trừ, mã giao dịch; lần chi 0₫ không gửi) và `commission.adjustment.created` (phát sinh khoản trừ: mã đơn, lý do, số tiền, trừ vào lần chi sau). Mỗi sự kiện gửi một lần (inbox); gửi sau khi ghi xong, lỗi thư chỉ ghi log.

## 4. Cấu hình (biến môi trường)

| Biến | Mặc định | Ghi chú |
|---|---|---|
| `DATABASE_URL` | bắt buộc | Database MariaDB chung của cả app (một biến cho mọi module) |
| `RABBITMQ_URL` | bắt buộc | `memory://` = bus sự kiện trong tiến trình (hosting); `amqp://...` = RabbitMQ |
| `JWT_PRIVATE_KEY` | bắt buộc | Khóa riêng RSA (PEM hoặc base64), chỉ service này dùng. Sinh cặp khóa: `pnpm jwt:keygen` |
| `JWT_PUBLIC_KEY` | tùy chọn | Nếu đặt thì phải khớp khóa riêng |
| `JWT_ISSUER` | `phucvi` | |
| `ACCESS_TOKEN_TTL_SECONDS` | 900 | |
| `REFRESH_TOKEN_TTL_DAYS` | 30 | |
| `CORS_ORIGINS` | `http://localhost:5173` | Danh sách phân cách bằng dấu phẩy |
| `BCRYPT_ROUNDS` | 12 | 4 đến 15 |
| `MAX_FAILED_LOGINS` / `LOGIN_LOCK_MINUTES` | 5 / 15 | |
| `OUTBOX_RELAY_ENABLED` | `true` | `false` để tắt relay outbox |

Thiếu hoặc sai cấu hình: app báo **tất cả** lỗi một lượt rồi dừng. Mẫu trong `.env.example`.

## 5. Chạy và kiểm thử

```powershell
pnpm db:up; pnpm db:migrate; pnpm db:seed          # MariaDB Docker (127.0.0.1:3307), bảng, dữ liệu mẫu
pnpm --filter @phucvi/standalone start             # cả app (6 miền) tại http://localhost:3000/api
pnpm --filter @phucvi/user test                # unit
pnpm --filter @phucvi/user test:integration    # cần MariaDB Docker; database phucvi_test đã migrate
```

Tạo khóa JWT: `pnpm jwt:keygen` rồi dán `JWT_PRIVATE_KEY` và `JWT_PUBLIC_KEY` vào `.env` (xem `.env.example`).

Thử bằng Postman: collection và environment ở `BE/postman/` (xem `BE/postman/README.md`), chạy được cả trong app lẫn bằng Postman CLI.

Tài khoản mẫu (admin và 2 CTV) tạo bởi seed; mật khẩu dev nằm trong `BE/services/user/prisma/seed.ts`.

## 6. Giới hạn hiện tại

- Giới hạn tốc độ theo IP do middleware gateway của app đảm nhận (đăng nhập, đăng ký, làm mới token: mặc định 20 lần/phút/IP).
- Chưa có xác minh email, đăng nhập 2 bước.
- Chỉ có một cặp khóa đang dùng, chưa có `kid` và endpoint JWKS: đổi khóa nghĩa là mọi access token đang dùng (tối đa 15 phút) mất hiệu lực, người dùng đăng nhập lại hoặc làm mới bằng refresh token (refresh token không phụ thuộc khóa). Xoay khóa không gián đoạn cần thêm `kid` và nhận nhiều khóa công khai cùng lúc.
- Khóa tài khoản theo email nên kẻ xấu có thể cố ý khóa tài khoản người khác 15 phút. Đây là đánh đổi thường gặp; giảm thiểu bằng giới hạn theo IP ở gateway (đã có).
- Chạy dev bằng `tsx`; bản production là `app.js` đóng gói bởi `BE/services/standalone/build.mjs`. `tsconfig.json` của module phải có `../../packages/shared-library/src/**/*.ts` trong `include`, nếu không `tsx` không áp dụng `experimentalDecorators` cho mã của thư viện.
