-- Dòng đơn ghi tổ hợp lựa chọn (màu, cỡ...) đã mua. Một đơn có thể mua nhiều tổ hợp của cùng một sản phẩm,
-- nên khóa duy nhất đổi từ (đơn, sản phẩm) sang (đơn, sản phẩm, tổ hợp); NULLS NOT DISTINCT để sản phẩm không có lựa chọn vẫn chỉ một dòng.
ALTER TABLE "ordering"."order_items" ADD COLUMN "variant_id" UUID;
ALTER TABLE "ordering"."order_items" ADD COLUMN "variant_name" TEXT;

DROP INDEX "ordering"."order_items_order_id_product_id_key";
CREATE UNIQUE INDEX "order_items_order_id_product_id_variant_id_key" ON "ordering"."order_items"("order_id", "product_id", "variant_id") NULLS NOT DISTINCT;
CREATE INDEX "order_items_order_id_idx" ON "ordering"."order_items"("order_id");
