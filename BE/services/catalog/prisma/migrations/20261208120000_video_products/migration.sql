-- Video gắn với sản phẩm: hiện ở mục "Video về sản phẩm" trên trang chi tiết các sản phẩm đó (tối đa 20 sản phẩm mỗi video).
-- show_on_home: có hiện ở mục video trang chủ hay không (video cũ giữ nguyên là có).
ALTER TABLE "catalog"."videos" ADD COLUMN "product_ids" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[];
ALTER TABLE "catalog"."videos" ADD COLUMN "show_on_home" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "catalog"."videos" ADD CONSTRAINT "videos_product_ids_max_check" CHECK (cardinality("product_ids") <= 20);
CREATE INDEX "videos_product_ids_idx" ON "catalog"."videos" USING GIN ("product_ids");
