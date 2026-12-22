# Postman: kiểm thử API

Mỗi miền một collection, tất cả gọi vào **app monolith** (một tiến trình, một cổng). `{{gatewayUrl}}` và `{{baseUrl}}` cùng trỏ về app (mặc định `http://localhost:3000/api`); `baseUrl` chỉ còn vì collection `user` viết từ thời mỗi miền một service.

| File | Request | Assertion | Nội dung |
|---|---|---|---|
| `phucvi-user.postman_collection.json` | 38 | 73 | Đăng ký, đăng nhập JWT, refresh token xoay vòng, đổi mật khẩu, quản trị người dùng |
| `phucvi-gateway.postman_collection.json` | 23 | 49 | Sức khỏe, mã yêu cầu, CORS, chặn `/internal/*`, giới hạn kích thước, mỗi nhóm đường dẫn trả đúng |
| `phucvi-catalog.postman_collection.json` | 31 | 59 | Danh mục, sản phẩm, API công khai, ẩn/hiện, sổ cái tồn kho |
| `phucvi-ordering.postman_collection.json` | 44 | 81 | Đặt hàng (giá lấy từ catalog, ship, idempotency), đơn của tôi (/my-orders: xem, hủy, xác nhận đã nhận), luồng trạng thái, CSKH, thanh toán, kho theo đơn |
| `phucvi-customer.postman_collection.json` | 35 | 70 | Hồ sơ khách, phân loại, đồng ý tư vấn, xuất Excel và nhật ký, ngưỡng, CTV không xem được khách |
| `phucvi-affiliate.postman_collection.json` | 56 | 102 | Hồ sơ CTV, duyệt/khóa, link theo kênh, hoa hồng theo đơn, xác nhận, chi trả, đơn hoàn sau khi chi (khoản trừ) |
| `phucvi-tracking.postman_collection.json` | 28 | 51 | Bấm link, tương tác, thống kê, cookie dùng được khi đặt hàng |
| `phucvi-local.postman_environment.json` | | | `gatewayUrl`, `baseUrl`, `adminEmail`, `adminPassword` (admin của seed, chỉ dùng local) |
| `cleanup-postman-data.ps1` | | | Xóa dữ liệu do các collection tạo ra (MariaDB trong Docker) |

> Chạy đạt cả 7 collection trên app monolith ngày 2026-12-22 (database thử riêng, vừa migrate và seed). Nhóm `4` của `gateway` ("đến đúng service") giờ chỉ còn ý nghĩa là mỗi nhóm đường dẫn trả đúng mã (401, 200, 400).

## Chuẩn bị

Cần database có **tài khoản admin của seed** (`admin@phucvifoods.vn` / `Dev@123456`). Seed **xóa dữ liệu hiện có** của từng miền: đừng chạy trên database đang giữ bản sao dữ liệu thật mà bạn còn cần. Nên tạo database thử riêng (vd `phucvi_postman` trong container `phucvi-mariadb`) rồi đặt `DATABASE_URL` trỏ vào nó **trong phiên terminal** (không sửa `.env`) trước khi migrate, seed và chạy app.

Collection `ordering` **bật quản lý tồn kho và nhận chuyển khoản** (kèm tài khoản ngân hàng giả) ở các bước `0.1a`–`0.1e` và không tắt lại; collection `affiliate`, `tracking` tải "ảnh" CCCD giả (vài byte WebP) vào `PRIVATE_DIR`. Vì vậy chỉ chạy trên database và thư mục thử.

Cách 1, app chạy trên máy:

```powershell
pnpm db:up                          # MariaDB (127.0.0.1:3307), Mailpit
pnpm db:migrate; pnpm db:seed       # tạo bảng và tài khoản admin của seed
$env:RATE_LIMIT_ENABLED="false"; pnpm --filter @phucvi/standalone start   # app ở http://localhost:3000/api
```

`.env` ở gốc repo phải có `DATABASE_URL` trỏ vào MariaDB local và cặp khóa `JWT_PRIVATE_KEY`, `JWT_PUBLIC_KEY` (`pnpm jwt:keygen`). Xem `BE/docs/database.md`.

Cách 2, cả hệ thống trong Docker (xem `BE/docs/deploy.md`): `$env:RATE_LIMIT_ENABLED="false"; pnpm stack:up`, `pnpm stack:seed`, rồi trỏ `gatewayUrl` và `baseUrl` vào Caddy (`http://localhost/api`).

**Luôn tắt giới hạn tốc độ khi chạy Postman** (`RATE_LIMIT_ENABLED=false`): collection gửi nhiều yêu cầu đăng nhập và đặt hàng từ một IP, sẽ chạm hạn mức (đăng nhập 20 lần/phút, đặt hàng 30 lần/phút). Giới hạn tốc độ đã có test tự động (`pnpm --filter @phucvi/gateway test`). Chạy xong nhớ bật lại.

## Chạy trong app Postman

1. Import các file `.json` ở trên.
2. Chọn environment **Phúc Vị - local**.
3. Chuột phải collection, **Run collection**, chạy theo thứ tự từ trên xuống.

Các request chạy **nối tiếp nhau**: token và id được lưu vào biến collection, nên không chạy lẻ khi chưa chạy các bước trước (nhóm `0. Chuẩn bị` tạo sẵn tài khoản, sản phẩm...). Mỗi collection tự chuẩn bị dữ liệu riêng nên các collection chạy độc lập, theo thứ tự nào cũng được.

## Chạy bằng Postman CLI

```powershell
postman collection run BE/postman/phucvi-catalog.postman_collection.json -e BE/postman/phucvi-local.postman_environment.json
# qua Caddy trong Docker:
postman collection run BE/postman/phucvi-catalog.postman_collection.json -e BE/postman/phucvi-local.postman_environment.json --env-var gatewayUrl=http://localhost/api --env-var baseUrl=http://localhost/api
```

Cảnh báo "Postman credentials are required" chỉ liên quan việc đẩy kết quả lên cloud, không ảnh hưởng chạy local.

## Mỗi lần chạy để lại gì

Collection không tự xóa dữ liệu: tài khoản `postman-*@example.com`, danh mục và sản phẩm `Postman ...`, khách và đơn của khách `Postman ...`, CTV `Postman CTV ...`, lượt bấm/tương tác của CTV đó, các dòng nhật ký xuất Excel. Dọn bằng:

```powershell
powershell -File BE/postman/cleanup-postman-data.ps1                        # MariaDB trong Docker: container phucvi-mariadb, database phucvi
powershell -File BE/postman/cleanup-postman-data.ps1 -Database phucvi_dev   # database khác trong cùng container
```

Script chỉ xóa dòng có tiền tố "Postman" hoặc email `postman-*@example.com`, và chỉ giữ dòng nhật ký xuất cũ nhất (của seed).

Collection `customer` đổi ngưỡng phân loại tạm thời rồi khôi phục ở bước cuối (`4.5`). Nếu chạy bị dừng giữa chừng ở nhóm 4, kiểm tra `segment.vip_min_orders` (mặc định 5) bằng `GET /customer-settings`.

## Lưu ý khi đọc kết quả

- Hoa hồng và việc trả hàng về kho phát sinh từ **sự kiện outbox** (bất đồng bộ, qua bus trong tiến trình): các bước liên quan chờ 2,5 giây. Máy chậm có thể cần tăng thời gian chờ trong request tương ứng (`4.3` của affiliate, `4.1` của ordering).
- Đăng ký (`/auth/register`) tạo tài khoản **khách** (CUSTOMER); admin duyệt hồ sơ CTV thì tài khoản mới thành CTV (qua sự kiện). Bước duyệt của `affiliate` và `tracking` chờ 2,5 giây rồi đăng nhập lại để lấy token vai trò AFFILIATE.
- Mã giới thiệu của CTV do hệ thống tự sinh; collection lưu mã từ phản hồi khi lập hồ sơ.

## Chưa có trong collection

- Khóa tài khoản sau 5 lần sai mật khẩu (user): khóa tài khoản test, khó chạy lại. Đã có test tự động.
- Giới hạn tốc độ: xem trên.
- Một miền lỗi, treo hoặc sập khi miền khác gọi tới: đã có test e2e tự động của từng miền (xem `shared-library.md` mục 3b).
