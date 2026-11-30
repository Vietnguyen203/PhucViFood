-- Mã giảm giá: bảng vouchers; đơn lưu mã đã dùng và số tiền giảm; tổng đơn = tạm tính - giảm + phí ship.
CREATE TABLE "ordering"."vouchers" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT,
    "discount_type" SMALLINT NOT NULL,
    "discount_value" BIGINT NOT NULL,
    "max_discount" BIGINT,
    "min_subtotal" BIGINT NOT NULL DEFAULT 0,
    "usage_limit" INTEGER,
    "used_count" INTEGER NOT NULL DEFAULT 0,
    "starts_at" TIMESTAMPTZ(6),
    "ends_at" TIMESTAMPTZ(6),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "vouchers_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "vouchers_type_chk" CHECK ("discount_type" IN (1, 2)),
    CONSTRAINT "vouchers_value_chk" CHECK ("discount_value" > 0 AND ("discount_type" = 2 OR "discount_value" <= 100)),
    CONSTRAINT "vouchers_max_discount_chk" CHECK ("max_discount" IS NULL OR "max_discount" > 0),
    CONSTRAINT "vouchers_min_subtotal_chk" CHECK ("min_subtotal" >= 0),
    CONSTRAINT "vouchers_usage_chk" CHECK (("usage_limit" IS NULL OR "usage_limit" > 0) AND "used_count" >= 0),
    CONSTRAINT "vouchers_window_chk" CHECK ("starts_at" IS NULL OR "ends_at" IS NULL OR "ends_at" > "starts_at")
);
CREATE UNIQUE INDEX "vouchers_code_key" ON "ordering"."vouchers"("code");

ALTER TABLE "ordering"."orders"
  ADD COLUMN "voucher_code" TEXT,
  ADD COLUMN "discount_amount" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "ordering"."orders" DROP CONSTRAINT "orders_amounts_chk";
ALTER TABLE "ordering"."orders"
  ADD CONSTRAINT "orders_amounts_chk" CHECK (
    "subtotal_amount" >= 0 AND "shipping_fee" >= 0
    AND "discount_amount" >= 0 AND "discount_amount" <= "subtotal_amount"
    AND "total_amount" = "subtotal_amount" - "discount_amount" + "shipping_fee"
  ),
  -- Không có mã thì không có số tiền giảm.
  ADD CONSTRAINT "orders_voucher_chk" CHECK ("voucher_code" IS NOT NULL OR "discount_amount" = 0);
