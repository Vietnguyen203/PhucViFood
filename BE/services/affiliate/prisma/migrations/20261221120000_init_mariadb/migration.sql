-- Migration đầu tiên của affiliate trên MariaDB 11.4 (chuyển từ PostgreSQL ngày 2026-12-21).
-- Lịch sử migration PostgreSQL giữ ở tag git postgres-final. Bảng do Prisma sinh; phần cuối viết tay:
-- ràng buộc CHECK dịch từ bản Postgres (mã số enum ở shared-library/src/contracts/codes.ts) và chỉ mục đặc biệt.

-- CreateTable
CREATE TABLE `affiliates` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `full_name` TEXT NOT NULL,
    `phone` VARCHAR(191) NOT NULL,
    `referral_code` VARCHAR(191) NOT NULL,
    `status` SMALLINT NOT NULL DEFAULT 1,
    `contract_start` DATE NULL,
    `contract_end` DATE NULL,
    `commission_rate_bps` INTEGER NOT NULL DEFAULT 1000,
    `bank_name` TEXT NULL,
    `bank_account_no` TEXT NULL,
    `bank_account_holder` TEXT NULL,
    `id_number` VARCHAR(191) NULL,
    `social_url` TEXT NULL,
    `id_card_front` TEXT NULL,
    `id_card_back` TEXT NULL,
    `referred_by_id` CHAR(36) NULL,
    `is_team` BOOLEAN NOT NULL DEFAULT false,
    `approved_at` DATETIME(3) NULL,
    `note` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `affiliates_user_id_key`(`user_id`),
    UNIQUE INDEX `affiliates_phone_key`(`phone`),
    UNIQUE INDEX `affiliates_referral_code_key`(`referral_code`),
    UNIQUE INDEX `affiliates_id_number_key`(`id_number`),
    INDEX `affiliates_referred_by_id_idx`(`referred_by_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `affiliate_links` (
    `id` CHAR(36) NOT NULL,
    `affiliate_id` CHAR(36) NOT NULL,
    `channel_code` VARCHAR(191) NOT NULL,
    `label` TEXT NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `affiliate_links_affiliate_id_channel_code_key`(`affiliate_id`, `channel_code`),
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

    INDEX `affiliate_outbox_events_pending_idx`(`published_at`, `next_attempt_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `commissions` (
    `id` CHAR(36) NOT NULL,
    `order_id` CHAR(36) NOT NULL,
    `order_code` TEXT NOT NULL,
    `affiliate_id` CHAR(36) NOT NULL,
    `link_id` CHAR(36) NULL,
    `channel_code` TEXT NULL,
    `rate_bps` INTEGER NOT NULL,
    `base_amount` BIGINT NOT NULL,
    `amount` BIGINT NOT NULL,
    `status` SMALLINT NOT NULL DEFAULT 1,
    `confirmed_at` DATETIME(3) NULL,
    `confirmed_by` SMALLINT NULL,
    `paid_at` DATETIME(3) NULL,
    `payout_id` CHAR(36) NULL,
    `cancelled_at` DATETIME(3) NULL,
    `cancel_reason` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `commissions_order_id_key`(`order_id`),
    INDEX `commissions_affiliate_id_status_idx`(`affiliate_id`, `status`),
    INDEX `commissions_payout_id_idx`(`payout_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payouts` (
    `id` CHAR(36) NOT NULL,
    `affiliate_id` CHAR(36) NOT NULL,
    `total_amount` BIGINT NOT NULL,
    `adjustment_amount` BIGINT NOT NULL DEFAULT 0,
    `paid_at` DATETIME(3) NOT NULL,
    `payment_reference` TEXT NULL,
    `note` TEXT NULL,
    `created_by` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `payouts_affiliate_id_paid_at_idx`(`affiliate_id`, `paid_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `team_periods` (
    `id` CHAR(36) NOT NULL,
    `affiliate_id` CHAR(36) NOT NULL,
    `period_type` SMALLINT NOT NULL,
    `period_start` DATE NOT NULL,
    `period_end` DATE NOT NULL,
    `rate_bps` INTEGER NOT NULL,
    `status` SMALLINT NOT NULL DEFAULT 1,
    `order_count` INTEGER NULL,
    `revenue_amount` BIGINT NULL,
    `amount` BIGINT NULL,
    `finalized_at` DATETIME(3) NULL,
    `finalized_by` CHAR(36) NULL,
    `paid_at` DATETIME(3) NULL,
    `paid_by` CHAR(36) NULL,
    `payment_reference` TEXT NULL,
    `note` TEXT NULL,
    `created_by` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `team_periods_status_period_end_idx`(`status`, `period_end`),
    UNIQUE INDEX `team_periods_affiliate_id_period_start_key`(`affiliate_id`, `period_start`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payout_requests` (
    `id` CHAR(36) NOT NULL,
    `affiliate_id` VARCHAR(36) NOT NULL,
    `amount` BIGINT NOT NULL,
    `status` SMALLINT NOT NULL DEFAULT 1,
    `note` TEXT NULL,
    `bank_name` TEXT NOT NULL,
    `bank_account_no` TEXT NOT NULL,
    `bank_account_holder` TEXT NOT NULL,
    `reject_reason` TEXT NULL,
    `handled_by` CHAR(36) NULL,
    `handled_at` DATETIME(3) NULL,
    `payout_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `payout_requests_affiliate_id_created_at_idx`(`affiliate_id`, `created_at`),
    INDEX `payout_requests_status_created_at_idx`(`status`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `adjustments` (
    `id` CHAR(36) NOT NULL,
    `commission_id` CHAR(36) NOT NULL,
    `order_id` CHAR(36) NOT NULL,
    `order_code` TEXT NOT NULL,
    `affiliate_id` CHAR(36) NOT NULL,
    `amount` BIGINT NOT NULL,
    `reason` TEXT NOT NULL,
    `status` SMALLINT NOT NULL DEFAULT 1,
    `applied_payout_id` CHAR(36) NULL,
    `applied_at` DATETIME(3) NULL,
    `waived_at` DATETIME(3) NULL,
    `waived_by` CHAR(36) NULL,
    `waive_reason` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `adjustments_commission_id_key`(`commission_id`),
    INDEX `adjustments_affiliate_id_status_created_at_idx`(`affiliate_id`, `status`, `created_at`),
    INDEX `adjustments_applied_payout_id_idx`(`applied_payout_id`),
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
CREATE TABLE `commission_outbox_events` (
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

    INDEX `commission_outbox_events_pending_idx`(`published_at`, `next_attempt_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `affiliates` ADD CONSTRAINT `affiliates_referred_by_id_fkey` FOREIGN KEY (`referred_by_id`) REFERENCES `affiliates`(`id`) ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `affiliate_links` ADD CONSTRAINT `affiliate_links_affiliate_id_fkey` FOREIGN KEY (`affiliate_id`) REFERENCES `affiliates`(`id`) ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `commissions` ADD CONSTRAINT `commissions_payout_id_fkey` FOREIGN KEY (`payout_id`) REFERENCES `payouts`(`id`) ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `adjustments` ADD CONSTRAINT `adjustments_commission_id_fkey` FOREIGN KEY (`commission_id`) REFERENCES `commissions`(`id`) ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `adjustments` ADD CONSTRAINT `adjustments_applied_payout_id_fkey` FOREIGN KEY (`applied_payout_id`) REFERENCES `payouts`(`id`) ON DELETE RESTRICT ON UPDATE NO ACTION;

-- ───────── Ràng buộc CHECK (dịch từ Postgres) ─────────
ALTER TABLE `adjustments` ADD CONSTRAINT `adjustments_amount_chk` CHECK ((amount > 0));
ALTER TABLE `adjustments` ADD CONSTRAINT `adjustments_applied_chk` CHECK (((status = 2) = ((applied_payout_id IS NOT NULL) AND (applied_at IS NOT NULL))));
ALTER TABLE `adjustments` ADD CONSTRAINT `adjustments_status_chk` CHECK ((status IN (1, 2, 3)));
ALTER TABLE `adjustments` ADD CONSTRAINT `adjustments_waived_chk` CHECK (((status = 3) = ((waived_at IS NOT NULL) AND (waived_by IS NOT NULL))));
ALTER TABLE `affiliate_links` ADD CONSTRAINT `affiliate_links_channel_chk` CHECK ((channel_code COLLATE utf8mb4_bin REGEXP '^[a-z0-9_-]{1,30}$'));
ALTER TABLE `affiliates` ADD CONSTRAINT `affiliates_contract_range_chk` CHECK (((contract_start IS NULL) OR (contract_end IS NULL) OR (contract_end >= contract_start)));
ALTER TABLE `affiliates` ADD CONSTRAINT `affiliates_id_number_chk` CHECK (((id_number IS NULL) OR (id_number COLLATE utf8mb4_bin REGEXP '^[0-9]{12}$')));
ALTER TABLE `affiliates` ADD CONSTRAINT `affiliates_phone_chk` CHECK ((phone COLLATE utf8mb4_bin REGEXP '^\\+84[0-9]{9}$'));
ALTER TABLE `affiliates` ADD CONSTRAINT `affiliates_rate_chk` CHECK (((commission_rate_bps >= 0) AND (commission_rate_bps <= 10000)));
ALTER TABLE `affiliates` ADD CONSTRAINT `affiliates_referral_code_chk` CHECK ((referral_code COLLATE utf8mb4_bin REGEXP '^[a-z0-9]{4,12}$'));
ALTER TABLE `affiliates` ADD CONSTRAINT `affiliates_referred_by_self_chk` CHECK (((referred_by_id IS NULL) OR (referred_by_id <> id)));
ALTER TABLE `affiliates` ADD CONSTRAINT `affiliates_social_url_chk` CHECK (((social_url IS NULL) OR (social_url COLLATE utf8mb4_bin REGEXP '^https?://')));
ALTER TABLE `affiliates` ADD CONSTRAINT `affiliates_status_chk` CHECK ((status IN (1, 2, 3, 4)));
ALTER TABLE `commissions` ADD CONSTRAINT `commissions_amounts_chk` CHECK (((base_amount >= 0) AND (amount >= 0) AND ((rate_bps >= 0) AND (rate_bps <= 10000))));
ALTER TABLE `commissions` ADD CONSTRAINT `commissions_cancelled_chk` CHECK (((status <> 4) OR (cancelled_at IS NOT NULL)));
ALTER TABLE `commissions` ADD CONSTRAINT `commissions_confirmed_by_chk` CHECK (((confirmed_by IS NULL) OR (confirmed_by IN (1, 2))));
ALTER TABLE `commissions` ADD CONSTRAINT `commissions_confirmed_chk` CHECK (((status NOT IN (2, 3)) OR (confirmed_at IS NOT NULL)));
ALTER TABLE `commissions` ADD CONSTRAINT `commissions_paid_chk` CHECK (((status <> 3) OR ((payout_id IS NOT NULL) AND (paid_at IS NOT NULL))));
ALTER TABLE `commissions` ADD CONSTRAINT `commissions_payout_only_when_paid_chk` CHECK (((payout_id IS NULL) OR (status = 3)));
ALTER TABLE `commissions` ADD CONSTRAINT `commissions_status_chk` CHECK ((status IN (1, 2, 3, 4)));
ALTER TABLE `payout_requests` ADD CONSTRAINT `payout_requests_amount_chk` CHECK ((amount > 0));
ALTER TABLE `payout_requests` ADD CONSTRAINT `payout_requests_state_chk` CHECK ((((status = 1) AND (handled_at IS NULL) AND (payout_id IS NULL) AND (reject_reason IS NULL)) OR ((status = 2) AND (handled_at IS NOT NULL) AND (payout_id IS NOT NULL) AND (reject_reason IS NULL)) OR ((status = 3) AND (handled_at IS NOT NULL) AND (payout_id IS NULL) AND (reject_reason IS NOT NULL)) OR ((status = 4) AND (handled_at IS NOT NULL) AND (payout_id IS NULL) AND (reject_reason IS NULL))));
ALTER TABLE `payout_requests` ADD CONSTRAINT `payout_requests_status_chk` CHECK ((status IN (1, 2, 3, 4)));
ALTER TABLE `payouts` ADD CONSTRAINT `payouts_adjustment_amount_chk` CHECK ((adjustment_amount >= 0));
ALTER TABLE `payouts` ADD CONSTRAINT `payouts_total_chk` CHECK ((total_amount >= 0));
ALTER TABLE `team_periods` ADD CONSTRAINT `team_periods_period_type_chk` CHECK ((period_type IN (1, 2, 3)));
ALTER TABLE `team_periods` ADD CONSTRAINT `team_periods_range_chk` CHECK ((period_end >= period_start));
ALTER TABLE `team_periods` ADD CONSTRAINT `team_periods_rate_chk` CHECK (((rate_bps >= 0) AND (rate_bps <= 10000)));
ALTER TABLE `team_periods` ADD CONSTRAINT `team_periods_status_chk` CHECK ((status IN (1, 2, 3)));

-- ───────── Chỉ mục đặc biệt ─────────
-- Mỗi CTV chỉ một yêu cầu rút tiền đang mở (Postgres: UNIQUE (affiliate_id) WHERE status = 1). Cột sinh NULL khi không mở nên không vướng.
ALTER TABLE `payout_requests` ADD COLUMN `open_affiliate_id` VARCHAR(36) AS (IF(`status` = 1, `affiliate_id`, NULL)) PERSISTENT;
CREATE UNIQUE INDEX `payout_requests_one_open_idx` ON `payout_requests`(`open_affiliate_id`);
