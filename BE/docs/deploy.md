# Chạy bằng Docker và Caddy

Web thật đang chạy trên hosting cPanel (xem `deploy-cpanel.md`). Tài liệu này dành cho chạy cả hệ thống trong Docker: ở máy cá nhân để thử, hoặc trên VPS nếu sau này chuyển khỏi hosting. **Chỉ Caddy mở cổng ra ngoài.**

```
Internet ──► Caddy (80/443, phục vụ giao diện) ──► api (app monolith: 6 miền + middleware gateway) ──► MariaDB (database phucvi)
                                                    watchdog (theo dõi) · backup (sao lưu hằng ngày) · Mailpit (thư thử)
```

Container `api` không có `ports` trong compose: chỉ Caddy gọi được nó trong mạng Docker (`api:3000`). Bus sự kiện chạy trong tiến trình (`RABBITMQ_URL=memory://`), giống hosting.

## 1. Chạy

Cần Docker và file `.env` ở gốc repo có đủ hai khóa (xem `.env.example`; thiếu thì app tự dừng và báo lỗi cấu hình trong log):

| Biến | Yêu cầu | Sinh nhanh |
|---|---|---|
| `JWT_PRIVATE_KEY` | khóa riêng RSA 2048, dùng để ký token | `pnpm jwt:keygen` (in cả hai khóa) |
| `JWT_PUBLIC_KEY` | khóa công khai tương ứng, dùng để kiểm tra token | cùng lệnh trên |

```powershell
pnpm stack:up        # build image (lần đầu vài phút) rồi bật toàn bộ
pnpm stack:logs      # xem log
pnpm stack:seed      # (tùy chọn) nạp dữ liệu mẫu, XÓA dữ liệu hiện có của từng miền
pnpm stack:down      # dừng và gỡ container (dữ liệu giữ trong volume Docker)
```

Kiểm tra: `http://localhost/api/health/services` phải báo `ok`, database và đủ 6 miền `up`. Cổng 80 bận thì đặt `HTTP_PORT=8080` (PowerShell: `$env:HTTP_PORT="8080"; pnpm stack:up`).

`pnpm db:up` chỉ bật hạ tầng (MariaDB ở `127.0.0.1:3307`, Mailpit, cùng Postgres và RabbitMQ còn giữ cho công cụ chuyển dữ liệu cũ) để chạy app trên máy: `pnpm --filter @phucvi/standalone start`. Các container thuộc profile `app` không chạy theo.

### Migration

Mặc định container `api` tự áp migration của `@phucvi/database` lúc khởi động (`RUN_MIGRATIONS=true`). Muốn tách bước migration khỏi việc khởi động:

```powershell
pnpm db:up                                   # MariaDB phải đang chạy
pnpm stack:migrate                           # chạy container api một lần với MIGRATE_ONLY=true: áp migration rồi thoát
$env:RUN_MIGRATIONS="false"; pnpm stack:up   # bật app, không tự áp migration nữa
```

Prisma không có migration lùi: sửa lỗi bằng một migration mới.

## 2. Biến môi trường của compose

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `HTTP_PORT`, `HTTPS_PORT` | 80, 443 | Cổng của Caddy trên máy |
| `SITE_ADDRESS` | `:80` | Địa chỉ Caddy phục vụ. Đặt tên miền thì Caddy tự lấy và gia hạn HTTPS |
| `CORS_ORIGINS` | `http://localhost:5173` | Nguồn web được phép gọi API (cách nhau bằng dấu phẩy) |
| `RATE_LIMIT_ENABLED` | `true` | Đặt `false` khi chạy bộ Postman |
| `RUN_MIGRATIONS` | `true` | `false`: app không tự áp migration (xem mục Migration) |
| `MARIADB_ROOT_PASSWORD` | `mariadb` | Mật khẩu root MariaDB (đặt giá trị mạnh khi chạy thật) |
| `SEO_INDEX` | `false` | `true`: cho Google lập chỉ mục (tham số lúc build giao diện) |

`DATABASE_URL`, `RABBITMQ_URL`, cổng và thư mục ảnh của `api` được compose đặt sẵn theo tên trong mạng Docker, không đọc từ `.env`. Vì vậy `.env` dùng cho dev (với `localhost`) không ảnh hưởng container.

## 3. Cách hoạt động

- **Image `phucvi/api`** (`BE/infra/docker/Dockerfile`, ngữ cảnh build là gốc repo): cài dependency, sinh Prisma client chung, chạy app monolith `BE/services/standalone` bằng `tsx`. Container `watchdog` dùng lại image này.
- **Khởi động** (`entrypoint.sh`): áp migration (trừ khi `RUN_MIGRATIONS=false`) rồi chạy app.
- **Healthcheck**: `api` tự gọi `/api/health`; Caddy chỉ khởi động khi `api` healthy.
- **Image `phucvi-web`** (`BE/infra/docker/web.Dockerfile`): Caddy cùng giao diện đã build, phục vụ cùng nguồn với `/api` nên không cần CORS. Đường dẫn không phải tệp trả `index.html`, tệp trong `/assets` cache vĩnh viễn, `index.html` không cache. Đổi giao diện thì build lại: `docker compose --profile app build caddy`.
- **Địa chỉ người dùng thật**: Caddy đặt `X-Forwarded-For` bằng IP người gọi; app chạy `TRUST_PROXY_HOPS=1` nên giới hạn tốc độ tính theo IP thật.
- **SEO**: mặc định không cho Google lập chỉ mục (giao diện chèn `noindex`, `robots.txt` chặn hết). Chạy thật thì đặt `PUBLIC_BASE_URL` là tên miền thật và `SEO_INDEX=true`, rồi build lại. `/sitemap.xml` và `/robots.txt` do app dựng từ dữ liệu thật; khu quản trị, tài khoản, thanh toán, tra cứu đơn, đăng nhập, tìm kiếm luôn bị chặn.
- **Thư**: mặc định vào Mailpit (xem ở http://localhost:8025, không gửi ra ngoài). Dùng SMTP thật thì đặt `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_SECURE`, `MAIL_FROM` trong `.env`.
- **Thanh toán VNPay**: tùy chọn, bật bằng `VNPAY_TMN_CODE` và `VNPAY_HASH_SECRET` (kèm `VNPAY_URL`, `VNPAY_RETURN_URL` nếu cần). Có tên miền công khai thì đăng ký IPN `https://<tên-miền>/api/public/payments/vnpay/ipn` trong trang quản trị VNPay.
- **Ảnh tải lên** nằm trong volume `phucvi-uploads` (ảnh sản phẩm) và `phucvi-private` (ảnh CCCD của CTV): giữ khi tạo lại container, được sao lưu cùng database.
- **Giới hạn kích thước**: `request_body max_size` của Caddy là 1 MiB, bằng giới hạn ảnh tải lên (`MAX_IMAGE_BYTES`). Nới ảnh thì nới cả Caddy.
- **Bí mật** truyền qua biến môi trường từ `.env`, không ghi cứng trong compose.
- MariaDB (3307), Postgres (5433), RabbitMQ (5672, 15672) và Mailpit (1025, 8025) chỉ mở cho chính máy chạy (`127.0.0.1`), không ra mạng LAN hay Internet.

## 4. Giới hạn hiện tại

- App chạy bằng `tsx` từ mã TypeScript, image gồm cả devDependencies. Bản hosting dùng gói đã đóng (`pnpm hosting:build`), nhỏ hơn.
- Trạng thái giới hạn tốc độ nằm trong bộ nhớ tiến trình (xem `gateway-service.md`).
- Đã có CI kiểm tra (xem `ci.md`); chưa có CD đẩy image lên registry và tự triển khai.

## 5. Chạy thật bằng Docker (máy của bạn hoặc VPS)

### Chuẩn bị `.env`

Chép `.env.production.example` thành `.env` trên máy chạy thật rồi điền: tên miền (`SITE_ADDRESS`, `PUBLIC_BASE_URL`, `CORS_ORIGINS`), khóa JWT sinh mới (`pnpm jwt:keygen`), mật khẩu MariaDB mạnh, SMTP thật, VNPay (tùy chọn), `ALERT_EMAIL`. Sau đó `pnpm stack:up` và kiểm tra:

```powershell
pnpm stack:check    # liệt kê mục đã ổn, nên làm, và PHẢI sửa (mã thoát 1 nếu còn mục phải sửa); không in bí mật
```

`stack:check` kiểm tra: khóa JWT, mật khẩu MariaDB không phải mặc định và khớp với database, `PUBLIC_BASE_URL` là https tên miền, giới hạn tốc độ đang bật, SMTP không phải Mailpit, VNPay đủ hai khóa và không còn cổng sandbox, `ALERT_EMAIL`, tài khoản nào còn mật khẩu mẫu `Dev@123456`, và bản sao lưu gần nhất.

**Đổi mật khẩu MariaDB trên volume đã có:** MariaDB chỉ đọc `MARIADB_ROOT_PASSWORD` lúc tạo volume lần đầu. Đổi trong `.env` sau đó thì app không kết nối được; đổi luôn trong database (`ALTER USER 'root'@'%' IDENTIFIED BY '...'`) rồi `pnpm stack:up`.

### Tài khoản

Bộ seed tạo tài khoản mẫu với mật khẩu `Dev@123456` (admin, CTV). Trước khi mở cho người ngoài, đổi mật khẩu từng tài khoản còn dùng, khóa hoặc xóa tài khoản không dùng ở trang admin Tài khoản:

```powershell
pnpm stack:set-password admin@phucvifoods.vn    # hỏi mật khẩu hai lần, không hiện ký tự; đăng xuất mọi phiên của tài khoản đó
```

Mật khẩu đi qua stdin vào container (không nằm trong tham số lệnh hay lịch sử lệnh), phải từ 8 ký tự, có chữ và số.

### Sao lưu

Container `backup` sao lưu database MariaDB (`mariadb-dump`, nén gzip) và ảnh tải lên **mỗi ngày sau `BACKUP_HOUR` giờ** (giờ Việt Nam, mặc định 2 giờ) vào thư mục `backups/` ở gốc repo (đổi bằng `BACKUP_DIR`), giữ `BACKUP_KEEP_DAYS` ngày (mặc định 14). Máy tắt lúc 2 giờ thì bật lên sẽ sao lưu bù. Mỗi bản là một thư mục `yyyymmdd-HHMMSS`; bản chưa xong có đuôi `.partial` và không bao giờ được dùng để khôi phục.

```powershell
pnpm stack:backup                               # sao lưu ngay
pnpm stack:backup-verify 20261201-103804        # mở thử vào database tạm rồi xóa: bản sao lưu dùng được không
pnpm stack:restore 20261201-103804              # kiểm tra bản đó, dừng app, GHI ĐÈ dữ liệu hiện tại, bật lại app
```

Thư mục `backups/` nằm cùng ổ với dữ liệu: hỏng ổ là mất cả hai. Nên đặt `BACKUP_DIR` vào thư mục được đồng bộ lên Google Drive hoặc OneDrive, hoặc chép định kỳ sang nơi khác. Thư mục này có dữ liệu khách nên đã nằm trong `.gitignore`.

### Theo dõi

Container `watchdog` hỏi `/api/health/services` mỗi phút; lỗi `WATCH_FAILURES` lần liên tiếp (mặc định 3) thì gửi thư "Hệ thống đang gặp sự cố" tới `ALERT_EMAIL`, hồi phục thì gửi thư kèm thời gian gián đoạn. Mỗi sự cố chỉ một cặp thư. Mỗi giờ nó cũng xem bản sao lưu gần nhất, quá 36 giờ chưa có bản mới thì báo một lần. Chưa đặt `ALERT_EMAIL` thì chỉ ghi log.

Watchdog chạy trên cùng máy nên **không báo được khi cả máy tắt hoặc mất mạng**. Thêm một dịch vụ theo dõi từ bên ngoài, ví dụ UptimeRobot hoặc Better Stack: theo dõi `https://<tên-miền>/healthz` (Caddy trả `ok`) mỗi 5 phút.

### Mở ra Internet từ máy cá nhân (Cloudflare Tunnel)

Không cần IP tĩnh hay mở cổng modem. Cần tên miền quản lý DNS bằng Cloudflare. Cài `cloudflared`, tạo đường hầm trỏ tên miền về `http://localhost:80`, giữ `SITE_ADDRESS=:80` (Cloudflare lo HTTPS). Máy tắt, ngủ hoặc mất mạng thì web không vào được; hợp để thử, chưa hợp để bán thật.
