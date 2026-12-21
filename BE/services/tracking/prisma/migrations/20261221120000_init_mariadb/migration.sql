-- Migration đầu tiên của tracking trên MariaDB 11.4 (chuyển từ PostgreSQL ngày 2026-12-21).
-- Lịch sử migration PostgreSQL giữ ở tag git postgres-final. Bảng do Prisma sinh; phần cuối viết tay:
-- ràng buộc CHECK dịch từ bản Postgres (mã số enum ở shared-library/src/contracts/codes.ts) và chỉ mục đặc biệt.

-- CreateTable
CREATE TABLE `referral_clicks` (
    `id` CHAR(36) NOT NULL,
    `affiliate_id` CHAR(36) NOT NULL,
    `link_id` CHAR(36) NULL,
    `channel_code` TEXT NULL,
    `visitor_id` CHAR(36) NOT NULL,
    `landing_path` TEXT NOT NULL,
    `user_agent` TEXT NULL,
    `ip_hash` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `referral_clicks_affiliate_id_created_at_idx`(`affiliate_id`, `created_at`),
    INDEX `referral_clicks_visitor_id_idx`(`visitor_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `tracking_events` (
    `id` CHAR(36) NOT NULL,
    `affiliate_id` CHAR(36) NULL,
    `visitor_id` CHAR(36) NOT NULL,
    `channel_code` TEXT NULL,
    `type` SMALLINT NOT NULL,
    `product_id` CHAR(36) NULL,
    `source` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `tracking_events_affiliate_id_type_created_at_idx`(`affiliate_id`, `type`, `created_at`),
    INDEX `tracking_events_visitor_id_idx`(`visitor_id`),
    INDEX `tracking_events_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `visits` (
    `id` CHAR(36) NOT NULL,
    `visitor_id` CHAR(36) NOT NULL,
    `affiliate_id` CHAR(36) NULL,
    `channel_code` TEXT NULL,
    `source` TEXT NOT NULL,
    `landing_path` TEXT NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `visits_created_at_idx`(`created_at`),
    INDEX `visits_visitor_id_idx`(`visitor_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ───────── Ràng buộc CHECK (dịch từ Postgres) ─────────
ALTER TABLE `tracking_events` ADD CONSTRAINT `tracking_events_type_chk` CHECK ((type IN (1, 2, 3)));
