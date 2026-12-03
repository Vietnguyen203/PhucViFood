-- Ô tròn lối tắt chia hai bộ: máy tính (1 DESKTOP, các ô có sẵn) và điện thoại (2 MOBILE).
ALTER TABLE "catalog"."shortcuts" ADD COLUMN "device" SMALLINT NOT NULL DEFAULT 1;
ALTER TABLE "catalog"."shortcuts" ADD CONSTRAINT "shortcuts_device_chk" CHECK ("device" IN (1, 2));
DROP INDEX IF EXISTS "catalog"."shortcuts_is_active_sort_order_idx";
CREATE INDEX "shortcuts_device_is_active_sort_order_idx" ON "catalog"."shortcuts"("device", "is_active", "sort_order");
