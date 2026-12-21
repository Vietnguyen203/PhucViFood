-- Một database MariaDB chung cho app monolith (phucvi). Bảng mã utf8mb4, so sánh không phân biệt hoa thường.
-- Trên hosting cPanel tên database có tiền tố tài khoản (vd hwingrou_phucvi); app lấy tên từ DATABASE_URL nên không phụ thuộc tên.
CREATE DATABASE IF NOT EXISTS phucvi       CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
-- Database tạm cho Prisma so sánh schema khi tạo migration (shadow database).
CREATE DATABASE IF NOT EXISTS prisma_shadow CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
