-- Team CTV: tài khoản admin đổi sang vai trò TEAM. Team không có hoa hồng theo từng đơn; hoa hồng tính theo kỳ
-- (% admin đặt từ đầu kỳ x doanh thu đơn đã hoàn tất trong kỳ).
-- Mã số enum (khớp shared-library contracts/codes.ts):
--   team_periods.period_type: 1 MONTH, 2 QUARTER, 3 YEAR
--   team_periods.status:      1 OPEN, 2 FINALIZED, 3 PAID

-- Hồ sơ nào là team (đồng bộ theo vai trò TEAM của tài khoản, qua sự kiện user.user.role_changed).
ALTER TABLE "affiliate"."affiliates" ADD COLUMN "is_team" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "commission"."team_periods" (
    "id" UUID NOT NULL,
    "affiliate_id" UUID NOT NULL,
    "period_type" SMALLINT NOT NULL,
    "period_start" DATE NOT NULL,
    "period_end" DATE NOT NULL,
    "rate_bps" INTEGER NOT NULL,
    "status" SMALLINT NOT NULL DEFAULT 1,
    "order_count" INTEGER,
    "revenue_amount" BIGINT,
    "amount" BIGINT,
    "finalized_at" TIMESTAMPTZ(6),
    "finalized_by" UUID,
    "paid_at" TIMESTAMPTZ(6),
    "paid_by" UUID,
    "payment_reference" TEXT,
    "note" TEXT,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "team_periods_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "team_periods_period_type_chk" CHECK ("period_type" IN (1, 2, 3)),
    CONSTRAINT "team_periods_status_chk" CHECK ("status" IN (1, 2, 3)),
    CONSTRAINT "team_periods_range_chk" CHECK ("period_end" >= "period_start"),
    CONSTRAINT "team_periods_rate_chk" CHECK ("rate_bps" BETWEEN 0 AND 10000)
);
CREATE UNIQUE INDEX "team_periods_affiliate_id_period_start_key" ON "commission"."team_periods"("affiliate_id", "period_start");
CREATE INDEX "team_periods_status_period_end_idx" ON "commission"."team_periods"("status", "period_end");
