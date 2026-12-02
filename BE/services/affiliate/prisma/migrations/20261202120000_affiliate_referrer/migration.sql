-- CTV ghi nhận người giới thiệu (CTV khác, cùng database nên có khóa ngoại); NULL = tự đăng ký.
ALTER TABLE "affiliate"."affiliates" ADD COLUMN "referred_by_id" UUID;
ALTER TABLE "affiliate"."affiliates"
  ADD CONSTRAINT "affiliates_referred_by_id_fkey" FOREIGN KEY ("referred_by_id") REFERENCES "affiliate"."affiliates"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "affiliates_referred_by_self_chk" CHECK ("referred_by_id" IS NULL OR "referred_by_id" <> "id");
CREATE INDEX "affiliates_referred_by_id_idx" ON "affiliate"."affiliates"("referred_by_id");
