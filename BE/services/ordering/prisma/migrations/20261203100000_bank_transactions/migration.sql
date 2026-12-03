-- Giao dịch ngân hàng SePay báo về qua webhook, kèm kết quả đối chiếu với đơn chuyển khoản.
CREATE TABLE "ordering"."bank_transactions" (
  "id" UUID NOT NULL,
  "sepay_id" BIGINT NOT NULL,
  "gateway" TEXT NOT NULL,
  "account_number" TEXT NOT NULL,
  "transfer_type" TEXT NOT NULL,
  "amount" BIGINT NOT NULL,
  "content" TEXT NOT NULL,
  "reference_code" TEXT,
  "transaction_at" TIMESTAMPTZ(6) NOT NULL,
  "order_code" TEXT,
  "order_id" UUID,
  "result" SMALLINT NOT NULL,
  "note" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "bank_transactions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "bank_transactions_result_chk" CHECK ("result" BETWEEN 1 AND 5),
  CONSTRAINT "bank_transactions_type_chk" CHECK ("transfer_type" IN ('in', 'out')),
  CONSTRAINT "bank_transactions_amount_chk" CHECK ("amount" >= 0)
);
CREATE UNIQUE INDEX "bank_transactions_sepay_id_key" ON "ordering"."bank_transactions"("sepay_id");
CREATE INDEX "bank_transactions_result_created_at_idx" ON "ordering"."bank_transactions"("result", "created_at");
CREATE INDEX "bank_transactions_order_id_idx" ON "ordering"."bank_transactions"("order_id");
