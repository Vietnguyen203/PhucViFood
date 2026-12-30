# Phúc Vị Foods

Web bán thực phẩm có chương trình cộng tác viên (CTV/affiliate), 1 người làm cùng AI. Đang chạy thật ở https://phucvi.hwingroup.com (hosting cPanel, database MariaDB của hosting, sao lưu hằng đêm bằng Cron `backup.mjs`): khách, CTV, admin dùng thật, dữ liệu thật; mọi thay đổi phải tính tới độ tin cậy, bảo mật và dữ liệu đang có.

## Quy tắc làm việc
- Trả lời tiếng Việt, ngắn gọn, có cấu trúc.
- Tên bảng/cột/biến và đường dẫn URL (cả API lẫn trang web) bằng tiếng Anh; comment và tài liệu bằng tiếng Việt. Nội dung hiển thị cho người dùng vẫn tiếng Việt.
- Git: chỉ commit khi người dùng nói rõ; chỉ push khi người dùng bảo push. Không commit tệp bí mật (`.env*`, `BE/services/standalone/release/hosting.env`).
- Không sửa file `.env`. Không hỏi, không in mật khẩu, khóa hay chuỗi kết nối.
- Web thật: khi kiểm tra chỉ đọc (không đăng nhập admin, không tạo tài khoản, không đặt đơn, không gửi thư). Sửa database thật phải hỏi trước.
- Deploy chỉ khi người dùng nói "deploy": build gói, gửi cho người dùng tự tải lên, rồi kiểm tra web thật (quy trình ở `BE/docs/deploy-cpanel.md`, mục *Cập nhật*).
- HwinGroup (`C:\Users\Admin\Desktop\HwinGroup`) chỉ để tham khảo, không sao chép.

## Lệnh
- FE (trong `FE/`): `pnpm exec tsc --noEmit -p .`, `pnpm test`, `pnpm build`.
- BE (trong từng package): `pnpm typecheck`, `pnpm test`; test tích hợp (`test:integration`) cần MariaDB, chạy trên CI.
- Gói hosting (ở thư mục gốc): `pnpm hosting:fe` → `FE/release/phucvi-fe.zip`; `pnpm hosting:build --target=debian-openssl-3.0.x` → `BE/services/standalone/release/phucvi-api.zip`; migration: `pnpm hosting:migrate`.
- Docker ở máy: `pnpm stack:up` (xem `BE/docs/deploy.md`).

## Công nghệ
NestJS + DDD + modular monolith (pnpm + Turborepo), React + Vite, MariaDB 11.4 (một database chung, schema chia 6 tệp theo miền trong `BE/packages/database`, không khóa ngoại xuyên miền), Prisma, outbox/inbox (bus trong tiến trình `memory://` hoặc RabbitMQ), Docker Compose, Caddy, GitHub Actions. Thư viện dùng chung: `BE/packages/shared-library`, `BE/packages/database`.

## Dữ liệu
- Khóa chính UUID (UUIDv7 sinh ở app bằng `@default(uuid(7))` của Prisma, DB không có default).
- Tiền: số nguyên VND (BigInt), không dùng số thực.
- Enum lưu DB dạng số nguyên (SMALLINT + CHECK), mã số ở `BE/packages/shared-library/src/contracts/codes.ts` (không đổi số đã dùng). Bên ngoài DB (API, JWT, sự kiện) dùng tên chuỗi, chuyển bằng codec.
- Một database MariaDB chung (`DATABASE_URL`), chia 6 miền logic (`user`, `catalog`, `ordering`, `customer`, `affiliate` + `commission`, `tracking`) với 47 bảng; các bảng trùng tên có tiền tố miền (`user_outbox_events`, `customer_settings`...). `tracking` không có outbox/inbox.
- Không khóa ngoại xuyên miền, không join chéo bảng miền khác trong nghiệp vụ (cần dữ liệu miền khác thì gọi qua `@phucvi/shared-library/ports` hoặc nghe sự kiện outbox/inbox).
- Giữ đủ dữ liệu thống kê (`visits`, `referral_clicks`, `tracking_events`): không xóa theo tuổi.

## Cấu trúc thư mục
- `FE/`: giao diện (React + Vite), gọi backend qua `/api`; trang và tính năng ở `FE/README.md`, quy tắc giao diện ở `FE/docs/ui-ux-rules.md`.
- `BE/packages/`: `database` (Prisma schema 6 tệp, migration chung, `PrismaService` & `DatabaseModule` dùng chung), `shared-library` (API, auth, contracts, messaging, ports).
- `BE/services/`: 6 module miền (`user`, `catalog`, `ordering`, `customer`, `affiliate`, `tracking`), `gateway` (middleware CORS, rate-limit, watchdog) và `standalone` (app monolith chạy cả 6 miền trong một tiến trình Node duy nhất).
- `BE/infra/`: Docker Compose (MariaDB 11.4, Mailpit; profile `app` chạy container `api` monolith + `caddy` + `watchdog`), Dockerfile, Caddyfile.
- `BE/docs/`: tài liệu từng miền (`*-service.md`), database (`database.md`), shared-library (`shared-library.md`), deploy (`deploy-cpanel.md`, `deploy.md`), CI (`ci.md`) và truy vấn mẫu.
- Thư mục gốc giữ cấu hình chung của monorepo (pnpm, Turborepo, tsconfig, `.env.example`).

## Giao diện
Mọi việc tạo, sửa hay rà soát giao diện (khách, CTV, admin) dùng skill `.claude/skills/frontend-design/SKILL.md` (quy trình) và theo `FE/docs/ui-ux-rules.md` (quy tắc). Không bao giờ được bỏ:
- Giữ nguyên nghiệp vụ và hợp đồng API; không bịa trường API, số liệu hay quy tắc.
- Lượt bấm, lượt xem không phải hoa hồng; hoa hồng dự kiến đang ẩn với CTV.
- Không đặt màu, font hay thư viện mới khi chưa được đồng ý.
- Báo rõ những gì chưa kiểm tra; không nói đã xem trên trình duyệt khi chưa xem.
