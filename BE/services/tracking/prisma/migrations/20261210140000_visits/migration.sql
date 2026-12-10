-- Lượt vào web của mọi khách (cả khách không qua link CTV), để admin biết khách đến từ đâu.
-- source: nguồn tự nhận ở web (facebook, google, zalo... hoặc "direct" = gõ thẳng / không rõ, "referral" = trang web khác).
CREATE TABLE "tracking"."visits" (
    "id" UUID NOT NULL,
    "visitor_id" UUID NOT NULL,
    "affiliate_id" UUID,
    "channel_code" TEXT,
    "source" TEXT NOT NULL,
    "landing_path" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "visits_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "visits_created_at_idx" ON "tracking"."visits"("created_at");
CREATE INDEX "visits_visitor_id_idx" ON "tracking"."visits"("visitor_id");

-- Tương tác (xem SP, thêm giỏ...) ghi cả cho khách không qua link CTV: affiliate_id để trống, kèm nguồn.
ALTER TABLE "tracking"."tracking_events" ALTER COLUMN "affiliate_id" DROP NOT NULL;
ALTER TABLE "tracking"."tracking_events" ADD COLUMN "source" TEXT;
CREATE INDEX "tracking_events_created_at_idx" ON "tracking"."tracking_events"("created_at");
