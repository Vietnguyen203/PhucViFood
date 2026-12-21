-- Migration đầu tiên của database chung (modular monolith, MariaDB 11.4), 2026-12-21.
-- Gộp 6 database cũ (user, catalog, ordering, customer, affiliate, tracking) vào một; bảng trùng tên có tiền tố miền.
-- Lịch sử: Postgres ở tag postgres-final, MariaDB 6 database ở commit ad160e5. Bảng do Prisma sinh; phần cuối viết tay:
-- CHECK dịch từ Postgres (mã số enum ở shared-library/src/contracts/codes.ts), cột sinh, collation, dữ liệu mặc định.
-- Khi sinh migration mới bằng prisma migrate diff: bỏ các lệnh DROP cột sinh variant_key, open_affiliate_id và chỉ mục của chúng.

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
CREATE TABLE `affiliate_settings` (
    `id` CHAR(36) NOT NULL,
    `key` VARCHAR(191) NOT NULL,
    `value` JSON NOT NULL,
    `description` TEXT NULL,
    `updated_by` CHAR(36) NULL,
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `affiliate_settings_key_key`(`key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `affiliate_outbox_events` (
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
CREATE TABLE `commission_inbox_events` (
    `id` CHAR(36) NOT NULL,
    `message_id` CHAR(36) NOT NULL,
    `consumer` VARCHAR(191) NOT NULL,
    `processed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `commission_inbox_events_message_id_consumer_key`(`message_id`, `consumer`),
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

-- CreateTable
CREATE TABLE `banners` (
    `id` CHAR(36) NOT NULL,
    `title` TEXT NOT NULL,
    `image_url` TEXT NOT NULL,
    `link_url` TEXT NULL,
    `slot` SMALLINT NOT NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `starts_at` DATETIME(3) NULL,
    `ends_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `banners_slot_is_active_sort_order_idx`(`slot`, `is_active`, `sort_order`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `shortcuts` (
    `id` CHAR(36) NOT NULL,
    `title` TEXT NOT NULL,
    `image_url` TEXT NOT NULL,
    `link_url` TEXT NULL,
    `device` SMALLINT NOT NULL DEFAULT 1,
    `sort_order` INTEGER NOT NULL DEFAULT 0,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `shortcuts_device_is_active_sort_order_idx`(`device`, `is_active`, `sort_order`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `articles` (
    `id` CHAR(36) NOT NULL,
    `slug` VARCHAR(191) NOT NULL,
    `title` TEXT NOT NULL,
    `category` TEXT NOT NULL,
    `excerpt` TEXT NOT NULL,
    `cover_image_url` TEXT NOT NULL,
    `body` MEDIUMTEXT NOT NULL,
    `is_published` BOOLEAN NOT NULL DEFAULT false,
    `published_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `articles_slug_key`(`slug`),
    INDEX `articles_is_published_published_at_idx`(`is_published`, `published_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `landing_pages` (
    `id` CHAR(36) NOT NULL,
    `slug` VARCHAR(191) NOT NULL,
    `title` TEXT NOT NULL,
    `seo_description` TEXT NULL,
    `cover_image_url` TEXT NULL,
    `background_image_url` TEXT NULL,
    `background_opacity` SMALLINT NOT NULL DEFAULT 100,
    `blocks` JSON NOT NULL,
    `theme` SMALLINT NOT NULL DEFAULT 1,
    `is_published` BOOLEAN NOT NULL DEFAULT false,
    `published_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `landing_pages_slug_key`(`slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `site_contents` (
    `id` CHAR(36) NOT NULL,
    `key` VARCHAR(191) NOT NULL,
    `value` JSON NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `site_contents_key_key`(`key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `videos` (
    `id` CHAR(36) NOT NULL,
    `title` TEXT NOT NULL,
    `video_url` TEXT NOT NULL,
    `thumbnail_url` TEXT NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `product_ids` JSON NOT NULL,
    `show_on_home` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `videos_is_active_sort_order_idx`(`is_active`, `sort_order`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `creators` (
    `id` CHAR(36) NOT NULL,
    `name` TEXT NOT NULL,
    `kind` SMALLINT NOT NULL,
    `headline` TEXT NULL,
    `image_url` TEXT NOT NULL,
    `link_url` TEXT NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `creators_is_active_sort_order_idx`(`is_active`, `sort_order`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `categories` (
    `id` CHAR(36) NOT NULL,
    `name` TEXT NOT NULL,
    `slug` VARCHAR(191) NOT NULL,
    `image_url` TEXT NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `deleted_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `categories_slug_key`(`slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `products` (
    `id` CHAR(36) NOT NULL,
    `category_id` CHAR(36) NULL,
    `name` TEXT NOT NULL,
    `slug` VARCHAR(191) NOT NULL,
    `sku` VARCHAR(191) NULL,
    `description` TEXT NULL,
    `unit` TEXT NULL,
    `price` BIGINT NOT NULL,
    `original_price` BIGINT NULL,
    `image_url` TEXT NULL,
    `gallery_urls` JSON NOT NULL,
    `video_urls` JSON NOT NULL,
    `stock_quantity` INTEGER NOT NULL DEFAULT 0,
    `search_text` TEXT NOT NULL DEFAULT '',
    `is_visible` BOOLEAN NOT NULL DEFAULT true,
    `is_featured` BOOLEAN NOT NULL DEFAULT false,
    `is_combo` BOOLEAN NOT NULL DEFAULT false,
    `options` JSON NOT NULL,
    `deleted_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `products_slug_key`(`slug`),
    UNIQUE INDEX `products_sku_key`(`sku`),
    INDEX `products_category_id_idx`(`category_id`),
    INDEX `products_is_visible_deleted_at_idx`(`is_visible`, `deleted_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `stock_movements` (
    `id` CHAR(36) NOT NULL,
    `product_id` CHAR(36) NOT NULL,
    `delta` INTEGER NOT NULL,
    `reason` SMALLINT NOT NULL,
    `order_id` CHAR(36) NULL,
    `note` TEXT NULL,
    `created_by` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `stock_movements_product_id_created_at_idx`(`product_id`, `created_at`),
    INDEX `stock_movements_order_id_idx`(`order_id`),
    UNIQUE INDEX `stock_movements_order_product_reason_key`(`order_id`, `product_id`, `reason`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `catalog_inbox_events` (
    `id` CHAR(36) NOT NULL,
    `message_id` CHAR(36) NOT NULL,
    `consumer` VARCHAR(191) NOT NULL,
    `processed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `catalog_inbox_events_message_id_consumer_key`(`message_id`, `consumer`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `catalog_outbox_events` (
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

    INDEX `catalog_outbox_events_pending_idx`(`published_at`, `next_attempt_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_combo_items` (
    `id` CHAR(36) NOT NULL,
    `combo_id` CHAR(36) NOT NULL,
    `product_id` CHAR(36) NOT NULL,
    `quantity` INTEGER NOT NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    INDEX `product_combo_items_product_id_idx`(`product_id`),
    UNIQUE INDEX `product_combo_items_combo_id_product_id_key`(`combo_id`, `product_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_variants` (
    `id` CHAR(36) NOT NULL,
    `product_id` CHAR(36) NOT NULL,
    `option_values` JSON NOT NULL,
    `price` BIGINT NOT NULL,
    `original_price` BIGINT NULL,
    `sku` VARCHAR(191) NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `product_variants_sku_key`(`sku`),
    INDEX `product_variants_product_id_idx`(`product_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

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
CREATE TABLE `customer_settings` (
    `id` CHAR(36) NOT NULL,
    `key` VARCHAR(191) NOT NULL,
    `value` JSON NOT NULL,
    `description` TEXT NULL,
    `updated_by` CHAR(36) NULL,
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `customer_settings_key_key`(`key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `customer_inbox_events` (
    `id` CHAR(36) NOT NULL,
    `message_id` CHAR(36) NOT NULL,
    `consumer` VARCHAR(191) NOT NULL,
    `processed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `customer_inbox_events_message_id_consumer_key`(`message_id`, `consumer`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `customer_outbox_events` (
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

    INDEX `customer_outbox_events_pending_idx`(`published_at`, `next_attempt_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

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
CREATE TABLE `ordering_settings` (
    `id` CHAR(36) NOT NULL,
    `key` VARCHAR(191) NOT NULL,
    `value` JSON NOT NULL,
    `description` TEXT NULL,
    `updated_by` CHAR(36) NULL,
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ordering_settings_key_key`(`key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ordering_outbox_events` (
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

    INDEX `ordering_outbox_events_pending_idx`(`published_at`, `next_attempt_at`),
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
CREATE TABLE `user_inbox_events` (
    `id` CHAR(36) NOT NULL,
    `message_id` CHAR(36) NOT NULL,
    `consumer` VARCHAR(191) NOT NULL,
    `processed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `user_inbox_events_message_id_consumer_key`(`message_id`, `consumer`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `user_outbox_events` (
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

    INDEX `user_outbox_events_pending_idx`(`published_at`, `next_attempt_at`),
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

-- AddForeignKey
ALTER TABLE `products` ADD CONSTRAINT `products_category_id_fkey` FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `stock_movements` ADD CONSTRAINT `stock_movements_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `product_combo_items` ADD CONSTRAINT `product_combo_items_combo_id_fkey` FOREIGN KEY (`combo_id`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `product_combo_items` ADD CONSTRAINT `product_combo_items_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `product_variants` ADD CONSTRAINT `product_variants_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `order_items` ADD CONSTRAINT `order_items_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `order_status_history` ADD CONSTRAINT `order_status_history_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `care_notes` ADD CONSTRAINT `care_notes_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `refresh_tokens` ADD CONSTRAINT `refresh_tokens_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `password_reset_tokens` ADD CONSTRAINT `password_reset_tokens_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION;

-- ───────── Ràng buộc CHECK (dịch từ Postgres) ─────────
-- user
ALTER TABLE `password_reset_tokens` ADD CONSTRAINT `password_reset_tokens_hash_chk` CHECK ((token_hash COLLATE utf8mb4_bin REGEXP '^[0-9a-f]{64}$'));
ALTER TABLE `refresh_tokens` ADD CONSTRAINT `refresh_tokens_expiry_chk` CHECK ((expires_at > created_at));
ALTER TABLE `refresh_tokens` ADD CONSTRAINT `refresh_tokens_hash_chk` CHECK ((token_hash COLLATE utf8mb4_bin REGEXP '^[0-9a-f]{64}$'));
ALTER TABLE `users` ADD CONSTRAINT `users_email_lowercase_chk` CHECK ((email COLLATE utf8mb4_bin = LOWER(email)));
ALTER TABLE `users` ADD CONSTRAINT `users_failed_login_attempts_chk` CHECK ((failed_login_attempts >= 0));
ALTER TABLE `users` ADD CONSTRAINT `users_role_chk` CHECK ((role IN (1, 2, 3, 4, 5)));
ALTER TABLE `users` ADD CONSTRAINT `users_status_chk` CHECK ((status IN (1, 2)));

-- catalog
ALTER TABLE `banners` ADD CONSTRAINT `banners_schedule_chk` CHECK (((starts_at IS NULL) OR (ends_at IS NULL) OR (ends_at > starts_at)));
ALTER TABLE `banners` ADD CONSTRAINT `banners_slot_chk` CHECK ((slot IN (1, 2)));
ALTER TABLE `creators` ADD CONSTRAINT `creators_kind_chk` CHECK ((kind IN (1, 2)));
ALTER TABLE `landing_pages` ADD CONSTRAINT `landing_pages_theme_chk` CHECK ((theme IN (1, 2, 3, 4, 5)));
ALTER TABLE `product_combo_items` ADD CONSTRAINT `product_combo_items_not_self_check` CHECK ((combo_id <> product_id));
ALTER TABLE `product_combo_items` ADD CONSTRAINT `product_combo_items_quantity_check` CHECK (((quantity >= 1) AND (quantity <= 99)));
ALTER TABLE `product_variants` ADD CONSTRAINT `product_variants_option_values_check` CHECK ((JSON_LENGTH(option_values) >= 1));
ALTER TABLE `product_variants` ADD CONSTRAINT `product_variants_original_price_check` CHECK (((original_price IS NULL) OR (original_price >= price)));
ALTER TABLE `product_variants` ADD CONSTRAINT `product_variants_price_check` CHECK ((price >= 0));
ALTER TABLE `products` ADD CONSTRAINT `products_gallery_urls_max_check` CHECK ((JSON_LENGTH(gallery_urls) <= 8));
ALTER TABLE `products` ADD CONSTRAINT `products_options_array_check` CHECK ((JSON_TYPE(options) = 'ARRAY'));
ALTER TABLE `products` ADD CONSTRAINT `products_original_price_chk` CHECK (((original_price IS NULL) OR (original_price >= price)));
ALTER TABLE `products` ADD CONSTRAINT `products_price_chk` CHECK ((price >= 0));
ALTER TABLE `products` ADD CONSTRAINT `products_stock_chk` CHECK ((stock_quantity >= 0));
ALTER TABLE `products` ADD CONSTRAINT `products_video_urls_max_check` CHECK ((JSON_LENGTH(video_urls) <= 8));
ALTER TABLE `shortcuts` ADD CONSTRAINT `shortcuts_device_chk` CHECK ((device IN (1, 2)));
ALTER TABLE `stock_movements` ADD CONSTRAINT `stock_movements_delta_chk` CHECK ((delta <> 0));
ALTER TABLE `stock_movements` ADD CONSTRAINT `stock_movements_order_chk` CHECK (((reason IN (1, 2)) = (order_id IS NOT NULL)));
ALTER TABLE `stock_movements` ADD CONSTRAINT `stock_movements_reason_chk` CHECK ((reason IN (1, 2, 3)));
ALTER TABLE `stock_movements` ADD CONSTRAINT `stock_movements_sign_chk` CHECK ((((reason <> 1) OR (delta < 0)) AND ((reason <> 2) OR (delta > 0))));
ALTER TABLE `videos` ADD CONSTRAINT `videos_product_ids_max_check` CHECK ((JSON_LENGTH(product_ids) <= 20));

-- ordering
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

-- customer
ALTER TABLE `consultation_requests` ADD CONSTRAINT `consultation_requests_status_chk` CHECK ((status IN (1, 2, 3)));
ALTER TABLE `customers` ADD CONSTRAINT `customers_consent_chk` CHECK (((NOT marketing_consent) OR (consent_at IS NOT NULL)));
ALTER TABLE `customers` ADD CONSTRAINT `customers_phone_chk` CHECK ((phone COLLATE utf8mb4_bin REGEXP '^\\+84[0-9]{9}$'));

-- affiliate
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

-- tracking
ALTER TABLE `tracking_events` ADD CONSTRAINT `tracking_events_type_chk` CHECK ((type IN (1, 2, 3)));

-- ───────── Viết tay (Prisma không khai báo được) ─────────
ALTER TABLE `landing_pages` ADD CONSTRAINT `landing_pages_background_opacity_check` CHECK (`background_opacity` BETWEEN 5 AND 100);
-- Postgres cũ: UNIQUE (order_id, product_id, variant_id) NULLS NOT DISTINCT. MariaDB coi NULL là khác nhau nên dùng cột sinh:
-- sản phẩm không có tổ hợp vẫn chỉ một dòng mỗi đơn.
ALTER TABLE `order_items` ADD COLUMN `variant_key` VARCHAR(36) AS (COALESCE(`variant_id`, '')) PERSISTENT;
CREATE UNIQUE INDEX `order_items_order_id_product_id_variant_id_key` ON `order_items`(`order_id`, `product_id`, `variant_key`);
-- Mỗi CTV chỉ một yêu cầu rút tiền đang mở (Postgres cũ: UNIQUE (affiliate_id) WHERE status = 1). Cột sinh NULL khi không mở.
ALTER TABLE `payout_requests` ADD COLUMN `open_affiliate_id` VARCHAR(36) AS (IF(`status` = 1, `affiliate_id`, NULL)) PERSISTENT;
CREATE UNIQUE INDEX `payout_requests_one_open_idx` ON `payout_requests`(`open_affiliate_id`);
-- So khớp tuyệt đối (phân biệt hoa thường) như Postgres: bảng mã mặc định utf8mb4_unicode_ci coi 'A' = 'a'.
ALTER TABLE `refresh_tokens` MODIFY `token_hash` VARCHAR(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL;
ALTER TABLE `password_reset_tokens` MODIFY `token_hash` VARCHAR(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL;
ALTER TABLE `orders` MODIFY `idempotency_key` VARCHAR(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL;

-- ───────── Dữ liệu mặc định ─────────
-- Ngưỡng phân loại khách: dịch vụ không có giá trị dự phòng trong mã (thiếu thì báo lỗi), nên database mới phải có đủ 5 ngưỡng.
-- INSERT IGNORE: database đã có (đã chép dữ liệu hoặc admin đã chỉnh) giữ nguyên. id ngẫu nhiên vì migration không sinh được UUIDv7.
INSERT IGNORE INTO `customer_settings` (`id`, `key`, `value`, `description`, `updated_at`) VALUES
  (UUID(), 'segment.returning_min_orders', '2', 'Từ số đơn hợp lệ này trở lên là khách quen', UTC_TIMESTAMP(3)),
  (UUID(), 'segment.vip_min_orders', '5', 'Từ số đơn hợp lệ này là VIP', UTC_TIMESTAMP(3)),
  (UUID(), 'segment.vip_min_spend', '5000000', 'Hoặc tổng chi tiêu (VND) từ mức này là VIP', UTC_TIMESTAMP(3)),
  (UUID(), 'activity.active_days', '60', 'Đơn gần nhất trong N ngày: hoạt động', UTC_TIMESTAMP(3)),
  (UUID(), 'activity.at_risk_days', '120', 'Đơn gần nhất trong N ngày: sắp rời; vượt mức này là đã rời', UTC_TIMESTAMP(3));
