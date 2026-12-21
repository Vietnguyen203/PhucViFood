-- Migration đầu tiên của customer trên MariaDB 11.4 (chuyển từ PostgreSQL ngày 2026-12-21).
-- Lịch sử migration PostgreSQL giữ ở tag git postgres-final. Bảng do Prisma sinh; phần cuối viết tay:
-- ràng buộc CHECK dịch từ bản Postgres (mã số enum ở shared-library/src/contracts/codes.ts) và chỉ mục đặc biệt.

-- CreateTable
CREATE TABLE `customers` (
    `id` CHAR(36) NOT NULL,
    `phone` VARCHAR(191) NOT NULL,
    `full_name` TEXT NOT NULL,
    `email` TEXT NULL,
    `province` VARCHAR(191) NULL,
    `ward` TEXT NULL,
    `address_line` TEXT NULL,
    `first_affiliate_id` CHAR(36) NULL,
    `first_channel_code` TEXT NULL,
    `marketing_consent` BOOLEAN NOT NULL DEFAULT false,
    `consent_at` DATETIME(3) NULL,
    `consent_withdrawn_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `customers_phone_key`(`phone`),
    INDEX `customers_province_idx`(`province`),
    INDEX `customers_first_affiliate_id_idx`(`first_affiliate_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `export_logs` (
    `id` CHAR(36) NOT NULL,
    `exported_by` CHAR(36) NOT NULL,
    `filters` JSON NULL,
    `row_count` INTEGER NOT NULL,
    `format` TEXT NOT NULL DEFAULT 'xlsx',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `export_logs_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `consultation_requests` (
    `id` CHAR(36) NOT NULL,
    `phone` VARCHAR(191) NOT NULL,
    `note` TEXT NULL,
    `source_path` TEXT NULL,
    `status` SMALLINT NOT NULL DEFAULT 1,
    `admin_note` TEXT NULL,
    `handled_by` CHAR(36) NULL,
    `handled_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `consultation_requests_status_created_at_idx`(`status`, `created_at`),
    INDEX `consultation_requests_phone_idx`(`phone`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `settings` (
    `id` CHAR(36) NOT NULL,
    `key` VARCHAR(191) NOT NULL,
    `value` JSON NOT NULL,
    `description` TEXT NULL,
    `updated_by` CHAR(36) NULL,
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `settings_key_key`(`key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `inbox_events` (
    `id` CHAR(36) NOT NULL,
    `message_id` CHAR(36) NOT NULL,
    `consumer` VARCHAR(191) NOT NULL,
    `processed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `inbox_events_message_id_consumer_key`(`message_id`, `consumer`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `outbox_events` (
    `id` CHAR(36) NOT NULL,
    `aggregate_type` TEXT NOT NULL,
    `aggregate_id` CHAR(36) NOT NULL,
    `event_type` TEXT NOT NULL,
    `payload` JSON NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `published_at` DATETIME(3) NULL,
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `last_error` TEXT NULL,
    `next_attempt_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `outbox_events_pending_idx`(`published_at`, `next_attempt_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ───────── Ràng buộc CHECK (dịch từ Postgres) ─────────
ALTER TABLE `consultation_requests` ADD CONSTRAINT `consultation_requests_status_chk` CHECK ((status IN (1, 2, 3)));
ALTER TABLE `customers` ADD CONSTRAINT `customers_consent_chk` CHECK (((NOT marketing_consent) OR (consent_at IS NOT NULL)));
ALTER TABLE `customers` ADD CONSTRAINT `customers_phone_chk` CHECK ((phone COLLATE utf8mb4_bin REGEXP '^\\+84[0-9]{9}$'));

-- ───────── Chỉ mục đặc biệt ─────────

-- ───────── Dữ liệu mặc định ─────────
-- Ngưỡng phân loại khách mặc định: dịch vụ không có giá trị dự phòng trong mã (thiếu ngưỡng thì báo lỗi), nên database mới phải có đủ 5 ngưỡng.
-- INSERT IGNORE: database đã có ngưỡng (đã seed hoặc admin đã chỉnh) giữ nguyên. id là UUID ngẫu nhiên vì migration không sinh được UUIDv7.
INSERT IGNORE INTO `settings` (`id`, `key`, `value`, `description`, `updated_at`) VALUES
  (UUID(), 'segment.returning_min_orders', '2', 'Từ số đơn hợp lệ này trở lên là khách quen', UTC_TIMESTAMP(3)),
  (UUID(), 'segment.vip_min_orders', '5', 'Từ số đơn hợp lệ này là VIP', UTC_TIMESTAMP(3)),
  (UUID(), 'segment.vip_min_spend', '5000000', 'Hoặc tổng chi tiêu (VND) từ mức này là VIP', UTC_TIMESTAMP(3)),
  (UUID(), 'activity.active_days', '60', 'Đơn gần nhất trong N ngày: hoạt động', UTC_TIMESTAMP(3)),
  (UUID(), 'activity.at_risk_days', '120', 'Đơn gần nhất trong N ngày: sắp rời; vượt mức này là đã rời', UTC_TIMESTAMP(3));
