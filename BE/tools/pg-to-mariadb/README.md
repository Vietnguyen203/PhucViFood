# Chép dữ liệu PostgreSQL → MariaDB

Dùng một lần khi chuyển database từ Neon (PostgreSQL) sang MariaDB của hosting cPanel. Chạy ở máy, không cần cài thêm thư viện:
- đọc PostgreSQL bằng `psql` trong container Docker;
- ghi MariaDB bằng Prisma client của từng service.

## Chuẩn bị
1. Bản PostgreSQL nguồn đã khôi phục vào một container Postgres 17 ở máy, đủ 6 database `*_db`.
   - Container mặc định là `phucvi-postgres`. Dùng container khác thì thêm `--pg-container <tên>`.
2. MariaDB ở máy đang chạy (`docker compose up -d mariadb` trong `BE/infra`) và 6 database đã có bảng: `prisma migrate deploy` của từng service.
3. Prisma client đã sinh cho MySQL: `pnpm db:generate` hoặc `prisma generate` trong từng service.

## Chạy (từ thư mục gốc repo)
```powershell
node BE/tools/pg-to-mariadb/pg-to-mariadb.mjs copy --report backups/doi-chieu.md
```
- **`copy`**
  - Xóa dữ liệu trong các bảng MariaDB đích, kể cả 5 ngưỡng mặc định mà migration customer chèn.
  - Chép từng database trong một transaction: lỗi ở bảng nào thì database đó không có gì.
  - Chép xong tự đối chiếu.
  - Chỉ chạy với MariaDB ở máy (localhost), trừ khi thêm `--allow-remote`.
- **`verify`**: chỉ đối chiếu, không ghi gì.
- Địa chỉ đích lấy từ `<SERVICE>_DATABASE_URL`, mặc định `mysql://root:mariadb@127.0.0.1:3307/<x>_db`.
- Mã thoát: 0 khi mọi bảng khớp, 1 khi có bảng lệch, 2 khi lỗi.

## Đối chiếu những gì
Mỗi bảng so:
- số dòng;
- tổng các cột BIGINT (tiền);
- số dòng theo `status`;
- mã băm từng dòng (mọi cột).

Bảng lệch thì báo tên cột lệch của tối đa 5 dòng.

## Khác biệt đã biết (không tính là lệch)
- **Giờ:** Postgres lưu tới micro giây, MariaDB `DATETIME(3)` lưu tới mili giây. Phần dưới mili giây bị cắt; so sánh cũng ở mức mili giây.
- **Bảng đổi tên:** `commission.outbox_events` → `commission_outbox_events` (affiliate gộp 2 schema vào một database).
- **Không chép:** bảng `_prisma_migrations`, vì MariaDB có lịch sử migration riêng.
- **Mã không phân biệt hoa thường:** MariaDB (`utf8mb4_unicode_ci`) coi `ABC` và `abc` là trùng ở cột duy nhất (vd SKU, slug). Nếu dữ liệu cũ có hai giá trị chỉ khác hoa thường hoặc dấu, `copy` báo lỗi trùng khóa và không chép database đó. Khi gặp, sửa dữ liệu ở bản nguồn rồi chạy lại.
