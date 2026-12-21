-- Migration đầu tiên của ordering trên MariaDB 11.4 (chuyển từ PostgreSQL ngày 2026-12-21).
-- Lịch sử migration PostgreSQL giữ ở tag git postgres-final. Bảng do Prisma sinh; phần cuối viết tay:
-- ràng buộc CHECK dịch từ bản Postgres (mã số enum ở shared-library/src/contracts/codes.ts) và chỉ mục đặc biệt.

-- CreateTable
CREATE TABLE `orders` (
    `id` CHAR(36) NOT NULL,
    `code` VARCHAR(191) NOT NULL,
    `idempotency_key` VARCHAR(191) NULL,
    `customer_id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NULL,
    `status` SMALLINT NOT NULL DEFAULT 1,
    `payment_method` SMALLINT NOT NULL,
    `payment_status` SMALLINT NOT NULL,
    `subtotal_amount` BIGINT NOT NULL,
    `voucher_code` TEXT NULL,
    `discount_amount` BIGINT NOT NULL DEFAULT 0,
    `shipping_fee` BIGINT NOT NULL DEFAULT 0,
    `total_amount` BIGINT NOT NULL,
    `affiliate_id` CHAR(36) NULL,
    `link_id` CHAR(36) NULL,
    `channel_code` TEXT NULL,
    `traffic_source` TEXT NULL,
    `referral_code_used` TEXT NULL,
    `attribution_source` SMALLINT NULL,
    `is_self_purchase` BOOLEAN NOT NULL DEFAULT false,
    `ship_name` TEXT NOT NULL,
    `ship_phone` TEXT NOT NULL,
    `ship_province` TEXT NOT NULL,
    `ship_ward` TEXT NOT NULL,
    `ship_address_line` TEXT NOT NULL,
    `customer_note` TEXT NULL,
    `placed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `payment_due_at` DATETIME(3) NULL,
    `delivered_at` DATETIME(3) NULL,
    `completed_at` DATETIME(3) NULL,
    `cancelled_at` DATETIME(3) NULL,
    `returned_at` DATETIME(3) NULL,
    `received_by` SMALLINT NULL,
    `cancel_reason` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `orders_code_key`(`code`),
    UNIQUE INDEX `orders_idempotency_key_key`(`idempotency_key`),
    INDEX `orders_customer_id_placed_at_idx`(`customer_id`, `placed_at`),
    INDEX `orders_user_id_placed_at_idx`(`user_id`, `placed_at`),
    INDEX `orders_affiliate_id_placed_at_idx`(`affiliate_id`, `placed_at`),
    INDEX `orders_status_placed_at_idx`(`status`, `placed_at`),
    INDEX `orders_placed_at_idx`(`placed_at`),
    INDEX `orders_payment_due_at_idx`(`payment_due_at`),
    INDEX `orders_cskh_queue_idx`(`status`, `delivered_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `order_items` (
    `id` CHAR(36) NOT NULL,
    `order_id` CHAR(36) NOT NULL,
    `product_id` CHAR(36) NOT NULL,
    `variant_id` VARCHAR(36) NULL,
    `variant_name` TEXT NULL,
    `product_name` TEXT NOT NULL,
    `unit_price` BIGINT NOT NULL,
    `quantity` INTEGER NOT NULL,
    `line_total` BIGINT NOT NULL,

    INDEX `order_items_order_id_idx`(`order_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `order_status_history` (
    `id` CHAR(36) NOT NULL,
    `order_id` CHAR(36) NOT NULL,
    `from_status` SMALLINT NULL,
    `to_status` SMALLINT NOT NULL,
    `actor_type` SMALLINT NOT NULL,
    `actor_id` CHAR(36) NULL,
    `note` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `order_status_history_order_id_created_at_idx`(`order_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `care_notes` (
    `id` CHAR(36) NOT NULL,
    `order_id` CHAR(36) NOT NULL,
    `note` TEXT NOT NULL,
    `contact_channel` SMALLINT NULL,
    `contacted_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_by` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `care_notes_order_id_contacted_at_idx`(`order_id`, `contacted_at`),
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

    INDEX `outbox_events_pending_idx`(`published_at`, `next_attempt_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `vouchers` (
    `id` CHAR(36) NOT NULL,
    `code` VARCHAR(191) NOT NULL,
    `description` TEXT NULL,
    `discount_type` SMALLINT NOT NULL,
    `discount_value` BIGINT NOT NULL,
    `max_discount` BIGINT NULL,
    `min_subtotal` BIGINT NOT NULL DEFAULT 0,
    `usage_limit` INTEGER NULL,
    `used_count` INTEGER NOT NULL DEFAULT 0,
    `starts_at` DATETIME(3) NULL,
    `ends_at` DATETIME(3) NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `vouchers_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `bank_transactions` (
    `id` CHAR(36) NOT NULL,
    `sepay_id` BIGINT NOT NULL,
    `gateway` TEXT NOT NULL,
    `account_number` TEXT NOT NULL,
    `transfer_type` TEXT NOT NULL,
    `amount` BIGINT NOT NULL,
    `content` TEXT NOT NULL,
    `reference_code` TEXT NULL,
    `transaction_at` DATETIME(3) NOT NULL,
    `order_code` TEXT NULL,
    `order_id` CHAR(36) NULL,
    `result` SMALLINT NOT NULL,
    `note` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `bank_transactions_sepay_id_key`(`sepay_id`),
    INDEX `bank_transactions_result_created_at_idx`(`result`, `created_at`),
    INDEX `bank_transactions_order_id_idx`(`order_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `order_items` ADD CONSTRAINT `order_items_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `order_status_history` ADD CONSTRAINT `order_status_history_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `care_notes` ADD CONSTRAINT `care_notes_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION;

-- ───────── Ràng buộc CHECK (dịch từ Postgres) ─────────
ALTER TABLE `bank_transactions` ADD CONSTRAINT `bank_transactions_amount_chk` CHECK ((amount >= 0));
ALTER TABLE `bank_transactions` ADD CONSTRAINT `bank_transactions_result_chk` CHECK (((result >= 1) AND (result <= 5)));
ALTER TABLE `bank_transactions` ADD CONSTRAINT `bank_transactions_type_chk` CHECK ((transfer_type IN ('in', 'out')));
ALTER TABLE `care_notes` ADD CONSTRAINT `care_notes_channel_chk` CHECK (((contact_channel IS NULL) OR (contact_channel IN (1, 2, 3))));
ALTER TABLE `order_items` ADD CONSTRAINT `order_items_line_total_chk` CHECK ((line_total = (unit_price * quantity)));
ALTER TABLE `order_items` ADD CONSTRAINT `order_items_price_chk` CHECK ((unit_price >= 0));
ALTER TABLE `order_items` ADD CONSTRAINT `order_items_quantity_chk` CHECK ((quantity > 0));
ALTER TABLE `order_status_history` ADD CONSTRAINT `order_status_history_actor_chk` CHECK ((actor_type IN (1, 2, 3, 4)));
ALTER TABLE `order_status_history` ADD CONSTRAINT `order_status_history_from_chk` CHECK (((from_status IS NULL) OR (from_status IN (1, 2, 3, 4, 5, 6, 7))));
ALTER TABLE `order_status_history` ADD CONSTRAINT `order_status_history_to_chk` CHECK ((to_status IN (1, 2, 3, 4, 5, 6, 7)));
ALTER TABLE `orders` ADD CONSTRAINT `orders_amounts_chk` CHECK (((subtotal_amount >= 0) AND (shipping_fee >= 0) AND (discount_amount >= 0) AND (discount_amount <= subtotal_amount) AND (total_amount = ((subtotal_amount - discount_amount) + shipping_fee))));
ALTER TABLE `orders` ADD CONSTRAINT `orders_attribution_chk` CHECK (((attribution_source IS NULL) = (affiliate_id IS NULL)));
ALTER TABLE `orders` ADD CONSTRAINT `orders_attribution_source_chk` CHECK (((attribution_source IS NULL) OR (attribution_source IN (1, 2))));
ALTER TABLE `orders` ADD CONSTRAINT `orders_cancelled_chk` CHECK (((status <> 6) OR (cancelled_at IS NOT NULL)));
ALTER TABLE `orders` ADD CONSTRAINT `orders_completed_chk` CHECK (((status <> 5) OR ((completed_at IS NOT NULL) AND (received_by IS NOT NULL))));
ALTER TABLE `orders` ADD CONSTRAINT `orders_delivered_at_chk` CHECK (((status NOT IN (4, 5)) OR (delivered_at IS NOT NULL)));
ALTER TABLE `orders` ADD CONSTRAINT `orders_idempotency_key_chk` CHECK (((idempotency_key IS NULL) OR ((char_length(idempotency_key) >= 8) AND (char_length(idempotency_key) <= 100))));
ALTER TABLE `orders` ADD CONSTRAINT `orders_payment_chk` CHECK ((((payment_method = 1) AND (payment_status IN (1, 3, 4))) OR ((payment_method IN (2, 3)) AND (payment_status IN (2, 3, 4)))));
ALTER TABLE `orders` ADD CONSTRAINT `orders_payment_method_chk` CHECK ((payment_method IN (1, 2, 3)));
ALTER TABLE `orders` ADD CONSTRAINT `orders_payment_status_chk` CHECK ((payment_status IN (1, 2, 3, 4)));
ALTER TABLE `orders` ADD CONSTRAINT `orders_received_by_chk` CHECK (((received_by IS NULL) OR (received_by IN (1, 2))));
ALTER TABLE `orders` ADD CONSTRAINT `orders_returned_chk` CHECK (((status <> 7) OR (returned_at IS NOT NULL)));
ALTER TABLE `orders` ADD CONSTRAINT `orders_self_purchase_chk` CHECK (((NOT is_self_purchase) OR (affiliate_id IS NOT NULL)));
ALTER TABLE `orders` ADD CONSTRAINT `orders_ship_phone_chk` CHECK ((ship_phone COLLATE utf8mb4_bin REGEXP '^\\+84[0-9]{9}$'));
ALTER TABLE `orders` ADD CONSTRAINT `orders_status_chk` CHECK ((status IN (1, 2, 3, 4, 5, 6, 7)));
ALTER TABLE `orders` ADD CONSTRAINT `orders_voucher_chk` CHECK (((voucher_code IS NOT NULL) OR (discount_amount = 0)));
ALTER TABLE `vouchers` ADD CONSTRAINT `vouchers_max_discount_chk` CHECK (((max_discount IS NULL) OR (max_discount > 0)));
ALTER TABLE `vouchers` ADD CONSTRAINT `vouchers_min_subtotal_chk` CHECK ((min_subtotal >= 0));
ALTER TABLE `vouchers` ADD CONSTRAINT `vouchers_type_chk` CHECK ((discount_type IN (1, 2)));
ALTER TABLE `vouchers` ADD CONSTRAINT `vouchers_usage_chk` CHECK ((((usage_limit IS NULL) OR (usage_limit > 0)) AND (used_count >= 0)));
ALTER TABLE `vouchers` ADD CONSTRAINT `vouchers_value_chk` CHECK (((discount_value > 0) AND ((discount_type = 2) OR (discount_value <= 100))));
ALTER TABLE `vouchers` ADD CONSTRAINT `vouchers_window_chk` CHECK (((starts_at IS NULL) OR (ends_at IS NULL) OR (ends_at > starts_at)));

-- ───────── Chỉ mục đặc biệt ─────────
-- Postgres: UNIQUE (order_id, product_id, variant_id) NULLS NOT DISTINCT. MariaDB coi NULL là khác nhau, nên dùng cột sinh: sản phẩm không có tổ hợp vẫn chỉ một dòng mỗi đơn.
ALTER TABLE `order_items` ADD COLUMN `variant_key` VARCHAR(36) AS (COALESCE(`variant_id`, '')) PERSISTENT;
CREATE UNIQUE INDEX `order_items_order_id_product_id_variant_id_key` ON `order_items`(`order_id`, `product_id`, `variant_key`);
-- So khớp tuyệt đối (phân biệt hoa thường) như Postgres: bảng mã mặc định utf8mb4_unicode_ci coi 'A' = 'a'.
ALTER TABLE `orders` MODIFY `idempotency_key` VARCHAR(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL;
