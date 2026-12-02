# Chạy trên hosting cPanel (không Docker)

Hosting dùng chung (cPanel) không có Docker, RabbitMQ, PostgreSQL. Bản chạy gộp (`BE/services/standalone`) đưa cả hệ thống lên được:

- **Giao diện**: tệp tĩnh trong thư mục web của tên miền (xem `FE/README.md`).
- **Backend**: một app Node.js (mục *Setup Node.js App* của cPanel). Trong một tiến trình có 6 service nghiệp vụ (mỗi service nghe một cổng nội bộ 127.0.0.1 ngẫu nhiên) và gateway (nhận `/api/*` từ Passenger). Mã nghiệp vụ giữ nguyên như bản Docker.
- **Sự kiện**: `RABBITMQ_URL=memory://` thì relay outbox giao sự kiện thẳng cho consumer trong cùng tiến trình (`shared-library/src/messaging/in-process.ts`). Đảm bảo vẫn như cũ: sự kiện nằm trong outbox cùng transaction với dữ liệu, consumer lỗi thì dòng outbox chưa được đánh dấu gửi và được gửi lại sau, inbox chống xử lý trùng. Khác bản Docker: không có dead-letter queue (sự kiện lỗi mãi nằm lại outbox, xem cột `last_error`), và app ngủ thì sự kiện chờ tới khi app thức.
- **Database**: Postgres bên ngoài (Neon), vẫn 6 database như bản Docker.
- **Ảnh**: thư mục trên hosting, ngoài thư mục web (`UPLOAD_DIR`, `PRIVATE_DIR`).

## Lần đầu

1. **Database (Neon)**: tạo project (vùng Singapore), tạo 6 database `user_db`, `affiliate_db`, `catalog_db`, `ordering_db`, `customer_db`, `tracking_db`. Lấy connection string từng database.
2. **Chép dữ liệu từ máy** (Docker đang chạy): tạo `BE/services/standalone/.env.hosting` (không lên git) gồm 6 dòng `USER_DATABASE_URL=...` ... `TRACKING_DATABASE_URL=...` trỏ tới Neon, rồi chạy `pnpm hosting:copy-db`. Lệnh chép cả cấu trúc, dữ liệu và lịch sử migration.
3. **Ảnh**: `pnpm hosting:files` tạo `BE/services/standalone/release/phucvi-data.zip`. Tải lên hosting, giải nén vào `/home/<tài khoản>/phucvi-data/` (có `uploads/` và `private/`).
4. **Đóng gói backend**: `pnpm hosting:build --target=<engine>`, chọn engine theo máy chủ (Terminal của cPanel: `openssl version; cat /etc/redhat-release`): RedHat/CloudLinux thì `rhel-openssl-1.1.x` hoặc `rhel-openssl-3.0.x`, Ubuntu (không có tệp redhat-release) thì `debian-openssl-3.0.x` (hosting hiện tại). Kết quả `BE/services/standalone/release/phucvi-api.zip`, khoảng 10 MB, không cần `npm install`.
5. **Tạo Node.js App**: Node 22, mode Production, Application root `phucvi-api`, Application URL `<tên miền>/api`, startup file `app.js`. Tải zip vào thư mục `phucvi-api` rồi giải nén.
6. **Cấu hình**: `pnpm hosting:env` tạo `BE/services/standalone/release/hosting.env` (điền sẵn database từ `.env.hosting` và khóa từ `.env`). Tải lên `phucvi-api`, đổi tên thành `.env`, đặt quyền 600 (hoặc tự điền từ `.env.example`). Bấm *Restart* app.
7. **Giữ app thức** (Cron Jobs, 5 phút một lần): `curl -fsS https://<tên miền>/api/health > /dev/null`.
8. **Giao diện**: `window.__PHUCVI_API_BASE__` trong `app-config.js` để trống (API cùng tên miền). `.htaccess` của giao diện đã bỏ qua `/api`.

Kiểm tra: `https://<tên miền>/api/health/services` trả 6 service `up`.

## Cập nhật

- Backend: build lại, tải zip đè vào `phucvi-api` (giữ `.env`), *Restart*.
- Migration mới: chạy `prisma migrate deploy` của service đó với URL Neon, trước khi restart.
- Giao diện: giải nén gói mới đè lên. Không ghi đè `.htaccess` nếu cPanel đã thêm dòng của Node.js App vào đó.
