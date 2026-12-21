// Chuẩn bị chuyển bản Docker trên máy sang hosting (chạy trên máy, Docker đang bật):
//   node BE/services/standalone/copy-to-hosting.mjs files   đóng gói ảnh tải lên và ảnh CCCD thành zip để tải lên hosting
//   node BE/services/standalone/copy-to-hosting.mjs env     tạo release/hosting.env (tải lên thư mục app, đổi tên thành .env):
//        điền sẵn từ hosting.env.example + DATABASE_URL của .env.hosting + khóa JWT của .env ở gốc repo
//   node BE/services/standalone/copy-to-hosting.mjs migrate áp migration mới lên database chung của hosting (trước khi tải backend mới)
//
// .env.hosting (tự tạo cạnh tệp này, KHÔNG đưa lên git) có một dòng DATABASE_URL=mysql://... của database hosting.
// Chép dữ liệu (Postgres/Neon -> MariaDB): dùng BE/tools/pg-to-mariadb (copy, verify) rồi nạp tệp SQL trên hosting.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const release = path.join(here, 'release');

function readEnvFile(file) {
  if (!fs.existsSync(file)) throw new Error(`Chưa có ${path.relative(process.cwd(), file)} (xem hướng dẫn ở đầu tệp này)`);
  const out = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

/**
 * Neon: địa chỉ "-pooler" đi qua PgBouncer (chế độ transaction), không hợp với pg_restore. Bỏ "-pooler" là địa chỉ kết
 * nối thẳng tới cùng database.
 */
const directUrl = (url) => url.replace(/(@[^/:]+?)-pooler\./, '$1.');

/** Lấy thư mục ảnh ra khỏi volume Docker (qua container api) rồi nén. */
function exportFiles() {
  fs.mkdirSync(release, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(release, '.files-'));
  const items = [
    { container: 'infra-api-1', from: '/data/uploads', name: 'uploads' },
    { container: 'infra-api-1', from: '/data/private', name: 'private' },
  ];
  for (const it of items) {
    const r = spawnSync('docker', ['cp', `${it.container}:${it.from}`, path.join(tmp, it.name)], { stdio: 'inherit' });
    if (r.status !== 0) throw new Error(`Không lấy được ${it.from} từ ${it.container} (stack Docker phải đang chạy)`);
  }
  const zip = path.join(release, 'phucvi-data.zip');
  fs.rmSync(zip, { force: true });
  const py = `
import os, sys, zipfile
root, out = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    for d, _, files in os.walk(root):
        for f in files:
            p = os.path.join(d, f)
            zi = zipfile.ZipInfo.from_file(p, os.path.relpath(p, root).replace(os.sep, '/'))
            zi.external_attr = 0o100644 << 16  # quyền 644 khi giải nén trên Linux
            zi.compress_type = zipfile.ZIP_DEFLATED
            with open(p, 'rb') as fh: z.writestr(zi, fh.read())
`;
  const r = spawnSync('python', ['-c', py, tmp, zip], { stdio: 'inherit' });
  fs.rmSync(tmp, { recursive: true, force: true });
  if (r.status !== 0) throw new Error('Nén thất bại');
  console.log(`Đã tạo ${path.relative(process.cwd(), zip)}: giải nén vào thư mục dữ liệu trên hosting (có uploads/ và private/).`);
}

/** Tạo cấu hình cho hosting. Tệp có bí mật: chỉ nằm trong release/ (không lên git), tải thẳng lên hosting. */
function buildHostingEnv() {
  const target = readEnvFile(path.join(here, '.env.hosting'));
  const local = readEnvFile(path.resolve(here, '..', '..', '..', '.env'));
  const values = {};
  if (!target.DATABASE_URL) throw new Error('.env.hosting thiếu DATABASE_URL');
  const url = directUrl(target.DATABASE_URL);
  values.DATABASE_URL = /[?&]connection_limit=/.test(url) ? url : `${url}${url.includes('?') ? '&' : '?'}connection_limit=5`;
  if (!local.JWT_PRIVATE_KEY) throw new Error('.env ở gốc repo thiếu JWT_PRIVATE_KEY');
  values.JWT_PRIVATE_KEY = local.JWT_PRIVATE_KEY;
  const lines = fs.readFileSync(path.join(here, 'hosting.env.example'), 'utf8').split(/\r?\n/)
    .map((line) => { const m = line.match(/^([A-Z_]+)=/); return m && values[m[1]] ? `${m[1]}=${values[m[1]]}` : line; });
  fs.mkdirSync(release, { recursive: true });
  const out = path.join(release, 'hosting.env');
  fs.writeFileSync(out, lines.join('\n'), { mode: 0o600 });
  console.log(`Đã tạo ${path.relative(process.cwd(), out)}: tải lên thư mục app trên hosting, đổi tên thành .env, quyền 600.`);
}

/**
 * Áp các migration còn thiếu lên database chung của hosting (prisma migrate deploy trong BE/packages/database,
 * địa chỉ từ DATABASE_URL của .env.hosting). Chạy trước khi tải bản backend mới lên.
 */
function migrateHosting() {
  const env = readEnvFile(path.join(here, '.env.hosting'));
  if (!env.DATABASE_URL) throw new Error('.env.hosting thiếu DATABASE_URL');
  const dbPkg = path.resolve(here, '..', '..', 'packages', 'database');
  const cli = path.join(dbPkg, 'node_modules', 'prisma', 'build', 'index.js');
  const r = spawnSync(process.execPath, [cli, 'migrate', 'deploy'], {
    cwd: dbPkg,
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: directUrl(env.DATABASE_URL) },
  });
  if (r.status !== 0) throw new Error('Migration database chung lỗi');
}

const cmd = process.argv[2];
try {
  if (cmd === 'files') exportFiles();
  else if (cmd === 'env') buildHostingEnv();
  else if (cmd === 'migrate') migrateHosting();
  else { console.error('Dùng: node copy-to-hosting.mjs files | env | migrate'); process.exit(1); }
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
