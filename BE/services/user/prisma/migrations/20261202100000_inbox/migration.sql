-- Inbox cho consumer của user service (sự kiện đổi trạng thái hồ sơ CTV): mỗi sự kiện chỉ xử lý một lần.
CREATE TABLE "user"."inbox_events" (
    "id" UUID NOT NULL,
    "message_id" UUID NOT NULL,
    "consumer" TEXT NOT NULL,
    "processed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "inbox_events_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "inbox_events_message_id_consumer_key" ON "user"."inbox_events"("message_id", "consumer");
