# FE Phúc Vị Foods

Giao diện React 19 + TypeScript + Vite (ban đầu xuất từ Figma Make; tiêu đề và cờ SEO của trang vẫn đọc từ `.figma/make/site.json` qua `vite.config.ts`). Quy tắc chung của dự án ở `../CLAUDE.md`.

- Trang, tính năng và API mỗi trang gọi: `README.md`.
- Quy tắc giao diện (token, CSS theo tiền tố, chuyển động, tiếp cận...): `docs/ui-ux-rules.md`; quy trình: skill `../.claude/skills/frontend-design/SKILL.md`.
- Không có dev server chạy sẵn: xem thử bằng `../.claude/launch.json` (`fe-live-api` gọi API thật, `fe-docker-api`, `fe-local-api`).
- Kiểm tra: `pnpm exec tsc --noEmit -p .` và `pnpm test` (vitest).
- `src/index.css`: các `@import` font đứng trước `@import "tailwindcss"`; style chung cho phần tử để trong `@layer base` để class tiện ích của Tailwind vẫn thắng.
