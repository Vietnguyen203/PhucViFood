-- Combo / set quà: sản phẩm có danh sách món bên trong.
ALTER TABLE "catalog"."products" ADD COLUMN "is_combo" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "catalog"."product_combo_items" (
    "id" UUID NOT NULL,
    "combo_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "product_combo_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "product_combo_items_quantity_check" CHECK ("quantity" BETWEEN 1 AND 99),
    CONSTRAINT "product_combo_items_not_self_check" CHECK ("combo_id" <> "product_id")
);

CREATE UNIQUE INDEX "product_combo_items_combo_id_product_id_key" ON "catalog"."product_combo_items"("combo_id", "product_id");
CREATE INDEX "product_combo_items_product_id_idx" ON "catalog"."product_combo_items"("product_id");

ALTER TABLE "catalog"."product_combo_items" ADD CONSTRAINT "product_combo_items_combo_id_fkey" FOREIGN KEY ("combo_id") REFERENCES "catalog"."products"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "catalog"."product_combo_items" ADD CONSTRAINT "product_combo_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "catalog"."products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
