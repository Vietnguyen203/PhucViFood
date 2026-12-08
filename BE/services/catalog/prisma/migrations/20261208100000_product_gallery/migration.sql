-- Ảnh phụ của sản phẩm (ngoài ảnh chính image_url), theo thứ tự admin xếp; tối đa 8 ảnh.
ALTER TABLE "catalog"."products" ADD COLUMN "gallery_urls" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "catalog"."products" ADD CONSTRAINT "products_gallery_urls_max_check" CHECK (cardinality("gallery_urls") <= 8);
