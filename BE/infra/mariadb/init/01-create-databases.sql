-- Mỗi service một database riêng (không khóa ngoại xuyên database). Bảng mã utf8mb4, so sánh không phân biệt hoa thường.
-- Trên hosting cPanel tên database có tiền tố tài khoản (vd hwingrou_catalog); app lấy tên từ địa chỉ kết nối nên không phụ thuộc tên.
CREATE DATABASE IF NOT EXISTS user_db      CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE IF NOT EXISTS catalog_db   CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE IF NOT EXISTS ordering_db  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE IF NOT EXISTS customer_db  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE IF NOT EXISTS affiliate_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE IF NOT EXISTS tracking_db  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
-- Database tạm cho Prisma so sánh schema khi tạo migration (shadow database).
CREATE DATABASE IF NOT EXISTS prisma_shadow CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
