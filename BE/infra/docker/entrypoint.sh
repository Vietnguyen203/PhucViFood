#!/bin/sh
# Khởi động app monolith trong container.
#   RUN_MIGRATIONS=true  (mặc định) : áp migration của @phucvi/database trước khi chạy app.
#   RUN_MIGRATIONS=false            : bỏ qua migration.
#   MIGRATE_ONLY=true               : chỉ áp migration rồi thoát.
set -e

if [ "${RUN_MIGRATIONS:-true}" != "false" ] || [ "${MIGRATE_ONLY:-false}" = "true" ]; then
  echo "[entrypoint] database: áp dụng migration"
  (cd /app/BE/packages/database && node node_modules/prisma/build/index.js migrate deploy)
fi

if [ "${MIGRATE_ONLY:-false}" = "true" ]; then
  echo "[entrypoint] chỉ áp migration, thoát"
  exit 0
fi

cd /app/BE/services/standalone
echo "[entrypoint] monolith: khởi động"
exec node node_modules/tsx/dist/cli.mjs src/main.ts
