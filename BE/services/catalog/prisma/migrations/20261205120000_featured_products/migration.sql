-- Sản phẩm nổi bật (admin tick) cho khối "Sản phẩm nổi bật" ở trang chủ.
ALTER TABLE "catalog"."products" ADD COLUMN "is_featured" BOOLEAN NOT NULL DEFAULT false;
