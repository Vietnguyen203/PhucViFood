-- Yêu cầu tư vấn: khách để lại SĐT ở trang chủ, admin gọi lại. status theo ConsultationStatusCode (1 NEW, 2 CONTACTED, 3 SPAM).
CREATE TABLE "customer"."consultation_requests" (
    "id" UUID NOT NULL,
    "phone" TEXT NOT NULL,
    "note" TEXT,
    "source_path" TEXT,
    "status" SMALLINT NOT NULL DEFAULT 1,
    "admin_note" TEXT,
    "handled_by" UUID,
    "handled_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "consultation_requests_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "consultation_requests_status_chk" CHECK ("status" IN (1, 2, 3))
);

CREATE INDEX "consultation_requests_status_created_at_idx" ON "customer"."consultation_requests"("status", "created_at");
CREATE INDEX "consultation_requests_phone_idx" ON "customer"."consultation_requests"("phone");
