-- CTV yêu cầu rút hoa hồng. Mỗi CTV một yêu cầu chờ (status 1); admin duyệt thì gắn đợt chi trả, từ chối thì có lý do.
CREATE TABLE "commission"."payout_requests" (
    "id" UUID NOT NULL,
    "affiliate_id" UUID NOT NULL,
    "amount" BIGINT NOT NULL,
    "status" SMALLINT NOT NULL DEFAULT 1,
    "note" TEXT,
    "bank_name" TEXT NOT NULL,
    "bank_account_no" TEXT NOT NULL,
    "bank_account_holder" TEXT NOT NULL,
    "reject_reason" TEXT,
    "handled_by" UUID,
    "handled_at" TIMESTAMPTZ(6),
    "payout_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "payout_requests_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "payout_requests_status_chk" CHECK ("status" IN (1, 2, 3, 4)),
    CONSTRAINT "payout_requests_amount_chk" CHECK ("amount" > 0),
    -- Dữ liệu đi kèm phải khớp trạng thái: chờ chưa có người xử lý; đã chi có đợt chi trả; từ chối có lý do; đã xử lý thì có giờ xử lý.
    CONSTRAINT "payout_requests_state_chk" CHECK (
      ("status" = 1 AND "handled_at" IS NULL AND "payout_id" IS NULL AND "reject_reason" IS NULL)
      OR ("status" = 2 AND "handled_at" IS NOT NULL AND "payout_id" IS NOT NULL AND "reject_reason" IS NULL)
      OR ("status" = 3 AND "handled_at" IS NOT NULL AND "payout_id" IS NULL AND "reject_reason" IS NOT NULL)
      OR ("status" = 4 AND "handled_at" IS NOT NULL AND "payout_id" IS NULL AND "reject_reason" IS NULL)
    )
);
CREATE INDEX "payout_requests_affiliate_id_created_at_idx" ON "commission"."payout_requests"("affiliate_id", "created_at");
CREATE INDEX "payout_requests_status_created_at_idx" ON "commission"."payout_requests"("status", "created_at");
-- Mỗi CTV chỉ được một yêu cầu đang chờ: hai lần bấm cùng lúc thì lần sau thua ở đây.
CREATE UNIQUE INDEX "payout_requests_one_open_idx" ON "commission"."payout_requests"("affiliate_id") WHERE "status" = 1;
