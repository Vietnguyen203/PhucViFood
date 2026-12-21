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
7. **Giữ app thức và báo lỗi** (Cron Jobs, 5 phút một lần; ô *Cron Email* đặt hộp thư nhận báo lỗi):
   `curl -fsS --max-time 30 https://<tên miền>/api/health/services > /dev/null 2>&1 || echo "API khong phan hoi"`.
   Cron chỉ gửi thư khi lệnh in ra chữ, tức là khi API lỗi hoặc không trả lời.
8. **Giao diện**: `window.__PHUCVI_API_BASE__` trong `app-config.js` để trống (API cùng tên miền). `.htaccess` của giao diện đã bỏ qua `/api`.

Kiểm tra: `https://<tên miền>/api/health/services` trả 6 service `up`.

## Cập nhật

- Backend: build lại, tải zip đè vào `phucvi-api` (giữ `.env`), *Restart*, rồi **tắt các bản app cũ** (bước dưới).
- **Tắt bản app cũ sau mỗi lần deploy backend.** Hosting LiteSpeed (`lsnode`) không tắt tiến trình cũ khi *Restart*: bản cũ chạy tiếp
  code cũ, chồng thêm mỗi lần deploy (đã gặp 4 bản cùng lúc, bản lâu nhất 17 ngày). Hậu quả: chạm trần *Number of Processes*
  (hosting đếm cả luồng, mỗi bản khoảng 18 luồng, trần 100) và Neon bị quét gấp nhiều lần nên nhanh hết hạn mức.
  Trong Terminal của cPanel (chỉ tắt app Node của web, không đụng PHP hay dữ liệu):

  ```bash
  pkill -f 'lsnode:/home/<tài khoản>/phucvi-api/'
  ```

  Mở trang web một lần để hosting bật bản mới, rồi kiểm tra chỉ còn **một** dòng `lsnode`, thời gian chạy (cột ELAPSED) vài phút:

  ```bash
  ps -u $(whoami) -o pid,nlwp,etime,cmd | grep lsnode
  ```

  Tổng số luồng của tài khoản (con số hosting so với trần 100): `ps -L -u $(whoami) --no-headers | wc -l`.
- Migration mới: `pnpm hosting:migrate` (áp migration còn thiếu lên 6 database Neon theo `.env.hosting`), trước khi tải backend mới và restart.
- Giao diện: `pnpm hosting:fe` (cho Google lập chỉ mục; thêm `-- --noindex` để chặn), giải nén gói mới đè lên. Không ghi đè `.htaccess` nếu cPanel đã thêm dòng của Node.js App vào đó.

## Đo lường và Google

Đặt trong `.env` của `phucvi-api` rồi *Restart* (không cần build lại giao diện):
- `SEO_INDEX=true`: robots.txt cho Google vào, kèm sitemap. Để `false` thì robots.txt chặn hết.
- `GA4_MEASUREMENT_ID=G-...`: Google Analytics 4.
- `META_PIXEL_ID=...` (một mình là đủ cho Pixel) và `META_CAPI_TOKEN=...`: Facebook Pixel trên trình duyệt và Conversions API báo đơn mới từ máy chủ (cùng mã đơn nên Facebook không đếm đôi). Thử bằng `META_TEST_EVENT_CODE` rồi xóa khi chạy thật.

GA4 và Pixel chỉ tải sau khi khách bấm "Đồng ý" ở khung cookie; Conversions API chỉ gửi đơn của khách đã đồng ý (có cookie `_fbp`). Search Console: thêm tài sản kiểu *Tên miền*, xác minh bằng bản ghi TXT ở nơi giữ DNS, rồi nộp `https://<tên miền>/sitemap.xml`.

## Thư

Gửi qua hộp thư của hosting (SMTP cổng 465, `MAIL_TRANSPORT=smtp` và các dòng `SMTP_*` trong `.env`). Tên miền gửi thư phải có bản ghi TXT SPF, DKIM, DMARC ở nơi giữ DNS (lấy giá trị ở cPanel > Email Deliverability). Nếu DNS không nằm trên hosting thì nút Repair của cPanel không có tác dụng, phải thêm ở nhà cung cấp DNS. Thiếu SPF/DKIM thì Gmail từ chối thư.

## Sao lưu

- **Database**: workflow `.github/workflows/backup-hosting-db.yml` chạy 02:00 mỗi ngày trên GitHub, `pg_dump` 6 database Neon, nén và mã hóa (AES-256, mật khẩu `BACKUP_PASSPHRASE`), lưu artifact 30 ngày. Cần thêm secret `NEON_<SERVICE>_DATABASE_URL` (6 cái, địa chỉ không có `-pooler`) và `BACKUP_PASSPHRASE`. Neon tự giữ thêm lịch sử 6 giờ (khôi phục theo thời điểm trong giao diện Neon).
- **Ảnh** (`phucvi-data`): nằm trong thư mục tài khoản hosting, được JetBackup của hosting sao lưu (cPanel > JetBackup 5).
- **Khôi phục database**: tải artifact về, giải mã rồi khôi phục từng database:
  `openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in phucvi-db-<ngày>.tar.gz.enc -out db.tar.gz` (nhập mật khẩu), giải nén ra `<service>_db.dump`, rồi
  `pg_restore --no-owner --no-acl --clean --if-exists -d "<URL Neon của database đó>" user_db.dump`.

## Chuyển khoản tự động (SePay)

SePay theo dõi tài khoản ngân hàng nhận tiền và gọi webhook khi có giao dịch; backend tìm mã đơn trong nội dung, đủ tiền thì tự ghi nhận đã thanh toán (giao dịch nào cũng được lưu, xem ở Admin > Giao dịch ngân hàng).

1. Đặt `SEPAY_WEBHOOK_KEY` (chuỗi ngẫu nhiên >= 16 ký tự) trong `.env` của app, Restart.
2. my.sepay.vn: liên kết tài khoản ngân hàng (trùng tài khoản trong Admin > Cấu hình bán hàng). Mục Webhooks > Thêm: sự kiện *Có tiền vào*, URL `https://<tên miền>/api/public/payments/sepay`, kiểu chứng thực *API Key* với đúng chuỗi ở bước 1.
3. Tên ngân hàng trong cấu hình bán hàng phải là tên viết tắt SePay nhận (vd Vietcombank, MBBank, ACB, Techcombank) để ảnh QR ở trang đơn hiện đúng.
