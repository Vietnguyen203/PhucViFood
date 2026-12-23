-- Sản phẩm hiển thị tại landing page nào (set quà tạo từ landing page): chỉ bán khi landing page đó đang bật.
-- NULL = sản phẩm của cửa hàng chung (mọi sản phẩm cũ). Cùng miền catalog nên có khóa ngoại.
ALTER TABLE `products` ADD COLUMN `landing_page_id` CHAR(36) NULL AFTER `is_combo`;
CREATE INDEX `products_landing_page_id_idx` ON `products`(`landing_page_id`);
ALTER TABLE `products` ADD CONSTRAINT `products_landing_page_id_fkey` FOREIGN KEY (`landing_page_id`) REFERENCES `landing_pages`(`id`) ON DELETE SET NULL ON UPDATE NO ACTION;
