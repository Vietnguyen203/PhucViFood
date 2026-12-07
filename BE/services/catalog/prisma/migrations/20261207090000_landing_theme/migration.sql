-- Chủ đề màu của landing page theo sự kiện (LandingThemeCode: 1 mặc định, 2 Tết, 3 Trung thu, 4 Noel, 5 Valentine).
ALTER TABLE "catalog"."landing_pages" ADD COLUMN "theme" SMALLINT NOT NULL DEFAULT 1;
ALTER TABLE "catalog"."landing_pages" ADD CONSTRAINT "landing_pages_theme_chk" CHECK ("theme" IN (1, 2, 3, 4, 5));
