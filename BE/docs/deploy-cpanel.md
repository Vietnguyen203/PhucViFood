# Chạy trên hosting cPanel (không Docker)

Hosting dùng chung (cPanel) không có Docker, RabbitMQ, PostgreSQL. Bản chạy gộp (`BE/services/standalone`) đưa cả hệ thống lên được:

- **Giao diện**: tệp tĩnh trong thư mục web của tên miền (xem `FE/README.md`).
- **Backend**: một app Node.js monolith (mục *Setup Node.js App* của cPanel), gói `BE/services/standalone`. Một tiến trình NestJS duy nhất chứa cả 6 miền nghiệp vụ, middleware của gateway (CORS, giới hạn tốc độ, log) và một `PrismaService` chung (một connection pool). Các miền gọi nhau trực tiếp qua ports trong tiến trình, không còn HTTP nội bộ `/internal/*`.
- **Sự kiện**: `RABBITMQ_URL=memory://` thì relay outbox giao sự kiện thẳng cho consumer trong cùng tiến trình (`shared-library/src/messaging/in-process.ts`). Đảm bảo vẫn như cũ: sự kiện nằm trong outbox cùng transaction với dữ liệu, consumer lỗi thì dòng outbox chưa được đánh dấu gửi và được gửi lại sau, inbox chống xử lý trùng. Khác bản RabbitMQ: không có dead-letter queue (sự kiện lỗi mãi nằm lại outbox, xem cột `last_error`), và app ngủ thì sự kiện chờ tới khi app thức.
- **Database**: một database MariaDB 11.4 chung (47 bảng trong `BE/packages/database`, một `DATABASE_URL` với `connection_limit=5`).
- **Ảnh**: thư mục trên hosting, ngoài thư mục web (`UPLOAD_DIR`, `PRIVATE_DIR`).

## Lần đầu

1. **Database (MariaDB của cPanel)**: mục *Manage My Databases* tạo một database (vd `<tài khoản>_pv`) và một user có ALL PRIVILEGES trên database đó.
2. **Chép dữ liệu**: chép dữ liệu cũ (Postgres/Neon) sang một database MariaDB ở máy rồi đối chiếu bằng `BE/tools/pg-to-mariadb` (`copy`, `verify`, xem README của công cụ). Xuất bằng `mariadb-dump`, tải tệp SQL lên hosting và nạp trong Terminal của cPanel (`mariadb -u <user> -p <database> < tệp.sql`). Tạo `BE/services/standalone/.env.hosting` (không lên git) có một dòng `DATABASE_URL=mysql://<user>:<mật khẩu>@localhost:3306/<database>` cho bước 6.
3. **Ảnh**: `pnpm hosting:files` tạo `BE/services/standalone/release/phucvi-data.zip`. Tải lên hosting, giải nén vào `/home/<tài khoản>/phucvi-data/` (có `uploads/` và `private/`).
4. **Đóng gói backend**: `pnpm hosting:build --target=<engine>`, chọn engine theo máy chủ (Terminal của cPanel: `openssl version; cat /etc/redhat-release`): RedHat/CloudLinux thì `rhel-openssl-1.1.x` hoặc `rhel-openssl-3.0.x`, Ubuntu (không có tệp redhat-release) thì `debian-openssl-3.0.x` (hosting hiện tại). Kết quả `BE/services/standalone/release/phucvi-api.zip`, khoảng 10 MB, không cần `npm install`.
5. **Tạo Node.js App**: Node 22, mode Production, Application root `phucvi-api`, Application URL `<tên miền>/api`, startup file `app.js`. Tải zip vào thư mục `phucvi-api` rồi giải nén.
6. **Cấu hình**: `pnpm hosting:env` tạo `BE/services/standalone/release/hosting.env` (điền sẵn database từ `.env.hosting` và khóa từ `.env`). Tải lên `phucvi-api`, đổi tên thành `.env`, đặt quyền 600 (hoặc tự điền từ `.env.example`). Bấm *Restart* app.
7. **Giữ app thức và báo lỗi** (Cron Jobs, 5 phút một lần; ô *Cron Email* đặt hộp thư nhận báo lỗi):
   `curl -fsS --max-time 30 https://<tên miền>/api/health/services > /dev/null 2>&1 || echo "API khong phan hoi hoac co su kien bi ket: mo /api/health/services de xem"`.
   Cron chỉ gửi thư khi lệnh in ra chữ: API không trả lời, database lỗi, hoặc có sự kiện nội bộ gửi lỗi từ 5 lần (`stuckEvents` > 0; xem cột `last_error` của các bảng `*_outbox_events`). Các trường hợp này trả HTTP 503.
8. **Giao diện**: `window.__PHUCVI_API_BASE__` trong `app-config.js` để trống (API cùng tên miền). `.htaccess` của giao diện đã bỏ qua `/api`.

Kiểm tra: `https://<tên miền>/api/health/services` trả `status: ok` (database `up`).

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
- Migration mới: `pnpm hosting:migrate` (áp migration của `@phucvi/database` lên `DATABASE_URL` trong `.env.hosting`), trước khi tải backend mới và restart.
- Giao diện: `pnpm hosting:fe` (cho Google lập chỉ mục; thêm `-- --noindex` để chặn), tải `phucvi-fe.zip` vào thư mục web rồi chạy
  trong Terminal. Lệnh giải nén đè lên, xóa các tệp trong `assets/` không còn trong gói (bản build cũ), rồi xóa zip; web không gián đoạn
  vì tệp mới có trước khi xóa tệp cũ:

  ```bash
  cd ~/phucvi.hwingroup.com && unzip -o -q phucvi-fe.zip && unzip -Z1 phucvi-fe.zip | grep '^assets/' | sort > /tmp/pv-keep && find assets -type f | sort | comm -23 - /tmp/pv-keep | xargs -r rm -v && rm phucvi-fe.zip /tmp/pv-keep && echo XONG
  ```

  Lệnh ghi đè cả `.htaccess`; nếu cPanel đã thêm dòng của Node.js App vào đó thì thêm `-x .htaccess` sau `phucvi-fe.zip` ở lệnh `unzip -o`.

## Đo lường và Google

Đặt trong `.env` của `phucvi-api` rồi *Restart* (không cần build lại giao diện):
- `SEO_INDEX=true`: robots.txt cho Google vào, kèm sitemap. Để `false` thì robots.txt chặn hết.
- `GA4_MEASUREMENT_ID=G-...`: Google Analytics 4.
- `META_PIXEL_ID=...` (một mình là đủ cho Pixel) và `META_CAPI_TOKEN=...`: Facebook Pixel trên trình duyệt và Conversions API báo đơn mới từ máy chủ (cùng mã đơn nên Facebook không đếm đôi). Thử bằng `META_TEST_EVENT_CODE` rồi xóa khi chạy thật.

GA4 và Pixel chỉ tải sau khi khách bấm "Đồng ý" ở khung cookie; Conversions API chỉ gửi đơn của khách đã đồng ý (có cookie `_fbp`). Search Console: thêm tài sản kiểu *Tên miền*, xác minh bằng bản ghi TXT ở nơi giữ DNS, rồi nộp `https://<tên miền>/sitemap.xml`.

## Thư

Gửi qua hộp thư của hosting (SMTP cổng 465, `MAIL_TRANSPORT=smtp` và các dòng `SMTP_*` trong `.env`). Tên miền gửi thư phải có bản ghi TXT SPF, DKIM, DMARC ở nơi giữ DNS (lấy giá trị ở cPanel > Email Deliverability). Nếu DNS không nằm trên hosting thì nút Repair của cPanel không có tác dụng, phải thêm ở nhà cung cấp DNS. Thiếu SPF/DKIM thì Gmail từ chối thư.

## Sao lưu

- **Database**: `backup.mjs` (có sẵn trong gói `phucvi-api.zip`, cạnh `app.js`) dump database MariaDB bằng `mariadb-dump`, nén gzip vào `~/phucvi-backups` (ngoài thư mục web, quyền 600), kiểm tra bản vừa tạo đọc được, giữ 14 ngày (`BACKUP_KEEP_DAYS`, `BACKUP_DIR` trong `.env` nếu muốn đổi). Thêm ở Cron Jobs, mỗi ngày lúc 02:00 (ô *Cron Email* là hộp thư nhận báo lỗi; thành công thì không có thư):
  ```bash
  /home/<tài khoản>/nodevenv/phucvi-api/22/bin/node /home/<tài khoản>/phucvi-api/backup.mjs
  ```
  Đường dẫn `node` đúng xem ở đầu trang *Setup Node.js App* (dòng lệnh "Enter to the virtual environment"). Chạy thử một lần trong Terminal với `--verbose` ở cuối để thấy tệp được tạo. Bản mới nhất ghi trong `~/phucvi-backups/LAST_OK`.
- **Ảnh**: cùng lượt chạy, `backup.mjs` nén `UPLOAD_DIR` (ảnh sản phẩm) và `PRIVATE_DIR` (ảnh CCCD) thành `~/phucvi-backups/files-<giờ>.tar.gz` (quyền 600, giữ cùng số ngày). Khôi phục: `tar -xzf ~/phucvi-backups/<tệp>.tar.gz -C ~/phucvi-data`.
- `phucvi-data` và `phucvi-backups` nằm trong thư mục tài khoản hosting nên JetBackup của hosting cũng sao lưu (cPanel > JetBackup 5). Thỉnh thoảng tải một cặp `*.sql.gz` + `files-*.tar.gz` mới nhất về máy để có bản ngoài hosting (tệp ảnh có CCCD: giữ kín).
- **Khôi phục database**: tạo (hoặc làm trống) database ở *Manage My Databases*, tạm dừng app, rồi trong Terminal:
  `gunzip -c ~/phucvi-backups/<tệp>.sql.gz | mariadb -u <user> -p <database>` (nhập mật khẩu), *Restart* app và tắt bản cũ như mục Cập nhật.

## Chuyển khoản tự động (SePay)

SePay theo dõi tài khoản ngân hàng nhận tiền và gọi webhook khi có giao dịch; backend tìm mã đơn trong nội dung, đủ tiền thì tự ghi nhận đã thanh toán (giao dịch nào cũng được lưu, xem ở Admin > Giao dịch ngân hàng).

1. Đặt `SEPAY_WEBHOOK_KEY` (chuỗi ngẫu nhiên >= 16 ký tự) trong `.env` của app, Restart.
2. my.sepay.vn: liên kết tài khoản ngân hàng (trùng tài khoản trong Admin > Cấu hình bán hàng). Mục Webhooks > Thêm: sự kiện *Có tiền vào*, URL `https://<tên miền>/api/public/payments/sepay`, kiểu chứng thực *API Key* với đúng chuỗi ở bước 1.
3. Tên ngân hàng trong cấu hình bán hàng phải là tên viết tắt SePay nhận (vd Vietcombank, MBBank, ACB, Techcombank) để ảnh QR ở trang đơn hiện đúng.
