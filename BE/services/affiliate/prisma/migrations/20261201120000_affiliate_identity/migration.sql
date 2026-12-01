-- Hồ sơ CTV thêm số CCCD (duy nhất), link mạng xã hội và tên tệp ảnh CCCD hai mặt (lưu ở thư mục riêng tư, không công khai).
ALTER TABLE "affiliate"."affiliates"
  ADD COLUMN "id_number" TEXT,
  ADD COLUMN "social_url" TEXT,
  ADD COLUMN "id_card_front" TEXT,
  ADD COLUMN "id_card_back" TEXT;
CREATE UNIQUE INDEX "affiliates_id_number_key" ON "affiliate"."affiliates"("id_number");
ALTER TABLE "affiliate"."affiliates"
  ADD CONSTRAINT "affiliates_id_number_chk" CHECK ("id_number" IS NULL OR "id_number" ~ '^[0-9]{12}$'),
  ADD CONSTRAINT "affiliates_social_url_chk" CHECK ("social_url" IS NULL OR "social_url" ~ '^https?://');
