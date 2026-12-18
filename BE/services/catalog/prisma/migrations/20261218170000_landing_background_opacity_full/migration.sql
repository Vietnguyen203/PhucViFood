-- Độ đậm ảnh nền landing cho chọn tới 100% (rõ hẳn). Từ commit 63a9d4f trang khách hiện ảnh nền rõ hẳn bất kể số lưu,
-- nên đưa các trang đang có về 100 để giữ đúng cái khách đang thấy; trang mới mặc định cũng rõ hẳn.
ALTER TABLE "catalog"."landing_pages" DROP CONSTRAINT "landing_pages_background_opacity_check";
ALTER TABLE "catalog"."landing_pages" ADD CONSTRAINT "landing_pages_background_opacity_check" CHECK ("background_opacity" BETWEEN 5 AND 100);
ALTER TABLE "catalog"."landing_pages" ALTER COLUMN "background_opacity" SET DEFAULT 100;
UPDATE "catalog"."landing_pages" SET "background_opacity" = 100;
