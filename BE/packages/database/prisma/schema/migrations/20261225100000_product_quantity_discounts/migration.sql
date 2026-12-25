-- Giảm theo số lượng của sản phẩm (admin đặt), vd [{"minQuantity":3,"percent":10}]: mua từ 3 thì mỗi món giảm 10%.
-- Mọi sản phẩm cũ nhận '[]' = không giảm.
ALTER TABLE `products` ADD COLUMN `quantity_discounts` JSON NOT NULL DEFAULT '[]' AFTER `options`;
ALTER TABLE `products` ADD CONSTRAINT `products_quantity_discounts_max_check` CHECK ((JSON_LENGTH(quantity_discounts) <= 5));
