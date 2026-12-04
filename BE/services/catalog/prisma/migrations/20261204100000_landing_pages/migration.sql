-- Landing page (trang chiến dịch) admin tự ghép từ các khối.
CREATE TABLE "catalog"."landing_pages" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "seo_description" TEXT,
    "cover_image_url" TEXT,
    "blocks" JSONB NOT NULL DEFAULT '[]',
    "is_published" BOOLEAN NOT NULL DEFAULT false,
    "published_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "landing_pages_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "landing_pages_slug_key" ON "catalog"."landing_pages"("slug");
