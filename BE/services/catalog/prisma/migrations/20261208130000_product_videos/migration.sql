-- Link video của sản phẩm, admin dán ngay trong form sản phẩm; hiện ở mục "Video về sản phẩm" trang chi tiết. Tối đa 8 video.
ALTER TABLE "catalog"."products" ADD COLUMN "video_urls" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "catalog"."products" ADD CONSTRAINT "products_video_urls_max_check" CHECK (cardinality("video_urls") <= 8);
