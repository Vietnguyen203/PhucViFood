-- Migration đầu tiên của user trên MariaDB 11.4 (chuyển từ PostgreSQL ngày 2026-12-21).
-- Lịch sử migration PostgreSQL giữ ở tag git postgres-final. Bảng do Prisma sinh; phần cuối viết tay:
-- ràng buộc CHECK dịch từ bản Postgres (mã số enum ở shared-library/src/contracts/codes.ts) và chỉ mục đặc biệt.

-- CreateTable
CREATE TABLE `users` (
    `id` CHAR(36) NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `password_hash` TEXT NOT NULL,
    `full_name` TEXT NULL,
    `role` SMALLINT NOT NULL,
    `status` SMALLINT NOT NULL DEFAULT 1,
    `last_login_at` DATETIME(3) NULL,
    `failed_login_attempts` INTEGER NOT NULL DEFAULT 0,
    `locked_until` DATETIME(3) NULL,
    `password_changed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `users_email_key`(`email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `refresh_tokens` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `family_id` CHAR(36) NOT NULL,
    `token_hash` VARCHAR(191) NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `revoked_at` DATETIME(3) NULL,
    `replaced_by_id` CHAR(36) NULL,
    `user_agent` TEXT NULL,
    `ip_address` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `refresh_tokens_token_hash_key`(`token_hash`),
    INDEX `refresh_tokens_user_id_idx`(`user_id`),
    INDEX `refresh_tokens_family_id_idx`(`family_id`),
    INDEX `refresh_tokens_expires_at_idx`(`expires_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `password_reset_tokens` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `token_hash` VARCHAR(191) NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `used_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `password_reset_tokens_token_hash_key`(`token_hash`),
    INDEX `password_reset_tokens_user_id_created_at_idx`(`user_id`, `created_at`),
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

-- AddForeignKey
ALTER TABLE `refresh_tokens` ADD CONSTRAINT `refresh_tokens_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `password_reset_tokens` ADD CONSTRAINT `password_reset_tokens_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION;

-- ───────── Ràng buộc CHECK (dịch từ Postgres) ─────────
ALTER TABLE `password_reset_tokens` ADD CONSTRAINT `password_reset_tokens_hash_chk` CHECK ((token_hash COLLATE utf8mb4_bin REGEXP '^[0-9a-f]{64}$'));
ALTER TABLE `refresh_tokens` ADD CONSTRAINT `refresh_tokens_expiry_chk` CHECK ((expires_at > created_at));
ALTER TABLE `refresh_tokens` ADD CONSTRAINT `refresh_tokens_hash_chk` CHECK ((token_hash COLLATE utf8mb4_bin REGEXP '^[0-9a-f]{64}$'));
ALTER TABLE `users` ADD CONSTRAINT `users_email_lowercase_chk` CHECK ((email COLLATE utf8mb4_bin = LOWER(email)));
ALTER TABLE `users` ADD CONSTRAINT `users_failed_login_attempts_chk` CHECK ((failed_login_attempts >= 0));
ALTER TABLE `users` ADD CONSTRAINT `users_role_chk` CHECK ((role IN (1, 2, 3, 4, 5)));
ALTER TABLE `users` ADD CONSTRAINT `users_status_chk` CHECK ((status IN (1, 2)));

-- ───────── Chỉ mục đặc biệt ─────────
-- So khớp tuyệt đối (phân biệt hoa thường) như Postgres: bảng mã mặc định utf8mb4_unicode_ci coi 'A' = 'a'.
ALTER TABLE `refresh_tokens` MODIFY `token_hash` VARCHAR(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL;
ALTER TABLE `password_reset_tokens` MODIFY `token_hash` VARCHAR(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL;
