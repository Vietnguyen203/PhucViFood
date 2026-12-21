-- Migration đầu tiên của catalog trên MariaDB 11.4 (chuyển từ PostgreSQL ngày 2026-12-21).
-- Lịch sử migration PostgreSQL giữ ở tag git postgres-final. Bảng do Prisma sinh; phần cuối viết tay:
-- ràng buộc CHECK dịch từ bản Postgres (mã số enum ở shared-library/src/contracts/codes.ts) và chỉ mục đặc biệt.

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

-- ───────── Ràng buộc CHECK (dịch từ Postgres) ─────────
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

-- ───────── Chỉ mục đặc biệt ─────────
ALTER TABLE `landing_pages` ADD CONSTRAINT `landing_pages_background_opacity_check` CHECK (`background_opacity` BETWEEN 5 AND 100);
