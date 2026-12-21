#!/bin/sh
# Sao lưu database MariaDB chung và ảnh tải lên. Chạy trong container "backup" (image mariadb, cùng phiên bản với máy chủ).
#   backup.sh            : chạy mãi, mỗi ngày một bản sau BACKUP_HOUR giờ (giờ Việt Nam); giữ BACKUP_KEEP_DAYS ngày.
#   backup.sh once       : sao lưu ngay một bản.
#   backup.sh verify DIR : mở thử từng file sao lưu vào database tạm rồi xóa, để chắc bản sao lưu dùng được.
#   backup.sh restore DIR: GHI ĐÈ dữ liệu hiện tại bằng bản sao lưu DIR (dừng app trước; xem restore-stack.mjs).
# Mỗi bản là một thư mục /backups/yyyymmdd-HHMMSS gồm <db>.sql.gz (mariadb-dump), uploads.tar.gz, private.tar.gz và MANIFEST.txt.
# Kết nối: MARIADB_HOST, MYSQL_PWD (mật khẩu root) trong môi trường của container.
set -eu

BACKUP_DIR=/backups
KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
HOUR="${BACKUP_HOUR:-2}"
DB="${BACKUP_DATABASE:-phucvi}"
sql() { mariadb -h "$MARIADB_HOST" -uroot "$@"; }

# Giờ Việt Nam (UTC+7 quanh năm). Chuỗi TZ kiểu POSIX nên không cần gói tzdata.
vn() { TZ=UTC-7 date "$@"; }

run_once() {
  stamp="$(vn +%Y%m%d-%H%M%S)"
  dir="$BACKUP_DIR/$stamp"
  tmp="$dir.partial"
  mkdir -p "$tmp"
  # Ghi ra tệp rồi mới nén: /bin/sh không có pipefail, dump lỗi giữa chừng sẽ không bị che bởi gzip thành công.
  mariadb-dump -h "$MARIADB_HOST" -uroot --single-transaction --quick --hex-blob --default-character-set=utf8mb4 --triggers \
    --result-file="$tmp/$DB.sql" "$DB"
  tail -c 200 "$tmp/$DB.sql" | grep -q -- '-- Dump completed' || { echo "[backup] dump $DB bị cắt ngang" >&2; exit 1; }
  gzip "$tmp/$DB.sql"
  if [ -d /data/uploads ]; then tar -czf "$tmp/uploads.tar.gz" -C /data uploads; fi
  if [ -d /data/private ]; then tar -czf "$tmp/private.tar.gz" -C /data private; fi # ảnh CCCD của CTV
  {
    echo "Sao luu Phuc Vi Foods luc $(vn '+%Y-%m-%d %H:%M:%S') (gio Viet Nam)"
    echo "Database: $DB"
    ls -l "$tmp"
  } > "$tmp/MANIFEST.txt"
  mv "$tmp" "$dir" # chỉ đổi tên khi đủ hết, nên thư mục không có đuôi .partial luôn là bản hoàn chỉnh
  echo "$stamp" > "$BACKUP_DIR/LAST_OK"
  echo "[backup] xong $dir ($(du -sh "$dir" | cut -f1))"
  # Bỏ bản cũ quá hạn và bản dở dang (lần chạy bị lỗi giữa chừng) cũ hơn một ngày.
  find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name '20*' ! -name '*.partial' -mtime +"$KEEP_DAYS" -exec rm -rf {} +
  find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name '*.partial' -mtime +1 -exec rm -rf {} +
}

need_dir() {
  [ -n "${1:-}" ] && [ -d "$BACKUP_DIR/$1" ] || { echo "[backup] không thấy bản sao lưu \"${1:-}\" trong $BACKUP_DIR" >&2; exit 2; }
}

verify() {
  need_dir "${1:-}"
  ok=0
  f="$BACKUP_DIR/$1/$DB.sql.gz"
  if [ ! -f "$f" ]; then
    echo "[verify] THIẾU $DB.sql.gz" >&2; ok=1
  else
    scratch="verify_$$"
    sql -e "CREATE DATABASE \`$scratch\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
    if gunzip -c "$f" | sql "$scratch"; then
      tables="$(sql -N -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = '$scratch'")"
      migrations="$(sql -N -e "SELECT COUNT(*) FROM \`$scratch\`._prisma_migrations WHERE finished_at IS NOT NULL")"
      echo "[verify] $DB: mở được, $tables bảng, $migrations migration"
    else
      echo "[verify] $DB: LỖI khi mở" >&2; ok=1
    fi
    sql -e "DROP DATABASE IF EXISTS \`$scratch\`"
  fi
  if [ -f "$BACKUP_DIR/$1/uploads.tar.gz" ]; then
    if tar -tzf "$BACKUP_DIR/$1/uploads.tar.gz" >/dev/null; then echo "[verify] ảnh: $(tar -tzf "$BACKUP_DIR/$1/uploads.tar.gz" | grep -vc '/$') tệp"; else echo "[verify] ảnh: tệp nén hỏng" >&2; ok=1; fi
  fi
  if [ -f "$BACKUP_DIR/$1/private.tar.gz" ]; then
    if tar -tzf "$BACKUP_DIR/$1/private.tar.gz" >/dev/null; then echo "[verify] ảnh CCCD: $(tar -tzf "$BACKUP_DIR/$1/private.tar.gz" | grep -vc '/$') tệp"; else echo "[verify] ảnh CCCD: tệp nén hỏng" >&2; ok=1; fi
  fi
  [ "$ok" = 0 ] && echo "[verify] bản $1 dùng được" || { echo "[verify] bản $1 có lỗi" >&2; exit 1; }
}

restore() {
  need_dir "${1:-}"
  f="$BACKUP_DIR/$1/$DB.sql.gz"
  [ -f "$f" ] || { echo "[restore] thiếu $DB.sql.gz, dừng" >&2; exit 1; }
  echo "[restore] $DB"
  # Xóa sạch rồi tạo lại database để không lẫn bảng hay dữ liệu mới hơn bản sao lưu.
  sql -e "DROP DATABASE IF EXISTS \`$DB\`; CREATE DATABASE \`$DB\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
  gunzip -c "$f" | sql "$DB"
  if [ -f "$BACKUP_DIR/$1/uploads.tar.gz" ]; then
    echo "[restore] ảnh tải lên"
    find /data/uploads -mindepth 1 -delete
    tar -xzf "$BACKUP_DIR/$1/uploads.tar.gz" -C /data
  fi
  if [ -f "$BACKUP_DIR/$1/private.tar.gz" ]; then
    echo "[restore] ảnh CCCD"
    find /data/private -mindepth 1 -delete
    tar -xzf "$BACKUP_DIR/$1/private.tar.gz" -C /data
  fi
  echo "[restore] xong, đã khôi phục bản $1"
}

case "${1:-loop}" in
  once) run_once ;;
  verify) verify "${2:-}" ;;
  restore) restore "${2:-}" ;;
  loop)
    echo "[backup] sao lưu mỗi ngày sau ${HOUR}:00 giờ Việt Nam, giữ ${KEEP_DAYS} ngày, lưu ở thư mục backups của máy"
    while true; do
      today="$(vn +%Y%m%d)"
      hour="$(expr "$(vn +%H)" + 0)"
      # Đã qua giờ hẹn và hôm nay chưa có bản nào: sao lưu (máy tắt lúc 2 giờ thì bật lên sẽ sao lưu bù).
      if [ "$hour" -ge "$HOUR" ] && ! ls -d "$BACKUP_DIR/$today"-* 2>/dev/null | grep -qv '\.partial$'; then
        run_once || echo "[backup] LỖI: lần sao lưu $(vn '+%Y-%m-%d %H:%M') thất bại, sẽ thử lại sau 5 phút" >&2
      fi
      sleep 300
    done
    ;;
  *) echo "Dùng: backup.sh [once | verify DIR | restore DIR]" >&2; exit 2 ;;
esac
