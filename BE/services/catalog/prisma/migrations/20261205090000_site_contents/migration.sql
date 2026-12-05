-- Nội dung trang web admin sửa được, theo khóa (vd home.brand_story).
CREATE TABLE "catalog"."site_contents" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "site_contents_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "site_contents_key_key" ON "catalog"."site_contents"("key");
