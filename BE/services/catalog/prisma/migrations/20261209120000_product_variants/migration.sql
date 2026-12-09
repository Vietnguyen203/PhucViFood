-- Biến thể sản phẩm: nhóm lựa chọn (màu, cỡ...) lưu trên sản phẩm, mỗi tổ hợp lựa chọn có giá riêng.
ALTER TABLE "catalog"."products" ADD COLUMN "options" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "catalog"."products" ADD CONSTRAINT "products_options_array_check" CHECK (jsonb_typeof("options") = 'array');

CREATE TABLE "catalog"."product_variants" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "option_values" TEXT[] NOT NULL,
    "price" BIGINT NOT NULL,
    "original_price" BIGINT,
    "sku" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "product_variants_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "product_variants_price_check" CHECK ("price" >= 0),
    CONSTRAINT "product_variants_original_price_check" CHECK ("original_price" IS NULL OR "original_price" >= "price"),
    CONSTRAINT "product_variants_option_values_check" CHECK (cardinality("option_values") >= 1)
);

CREATE UNIQUE INDEX "product_variants_sku_key" ON "catalog"."product_variants"("sku");
CREATE INDEX "product_variants_product_id_idx" ON "catalog"."product_variants"("product_id");

ALTER TABLE "catalog"."product_variants" ADD CONSTRAINT "product_variants_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "catalog"."products"("id") ON DELETE CASCADE ON UPDATE CASCADE;
