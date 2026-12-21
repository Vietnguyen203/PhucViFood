// Áp migration của database chung (@phucvi/database) như một bước riêng TRƯỚC khi bật app (chạy `pnpm stack:migrate`).
//   pnpm stack:migrate                    # áp migration (cần MariaDB đang chạy: pnpm db:up)
//   $env:RUN_MIGRATIONS="false"; pnpm stack:up   # bật app, không tự áp migration nữa
// Chạy container api một lần (docker compose run --rm), dùng đúng image và cấu hình của app.
import { spawnSync } from 'node:child_process';

const compose = ['compose', '--env-file', '.env', '-f', 'BE/infra/docker-compose.yml', '--profile', 'app'];
const r = spawnSync('docker', [...compose, 'run', '--rm', '--no-deps', '-e', 'MIGRATE_ONLY=true', 'api'], { stdio: 'inherit' });
if (r.status !== 0) console.error(`Migration lỗi (mã ${r.status}).`);
process.exit(r.status === 0 ? 0 : 1);
