-- Nền chìm của landing page: ảnh mờ phủ cả trang sau các khối, độ đậm theo phần trăm (bỏ trống ảnh = không có nền chìm).
ALTER TABLE "catalog"."landing_pages" ADD COLUMN "background_image_url" TEXT;
ALTER TABLE "catalog"."landing_pages" ADD COLUMN "background_opacity" SMALLINT NOT NULL DEFAULT 20;
ALTER TABLE "catalog"."landing_pages" ADD CONSTRAINT "landing_pages_background_opacity_check" CHECK ("background_opacity" BETWEEN 5 AND 60);
