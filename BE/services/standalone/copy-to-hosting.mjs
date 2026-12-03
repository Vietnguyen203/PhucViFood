// Chuyển dữ liệu từ bản Docker trên máy sang hosting (chạy trên máy, Docker đang bật):
//   node BE/services/standalone/copy-to-hosting.mjs db      sao chép 6 database (cấu trúc + dữ liệu + lịch sử migration) sang Postgres của hosting
//   node BE/services/standalone/copy-to-hosting.mjs files   đóng gói ảnh tải lên và ảnh CCCD thành zip để tải lên hosting
//   node BE/services/standalone/copy-to-hosting.mjs env     tạo release/hosting.env (tải lên thư mục app, đổi tên thành .env):
//        điền sẵn từ hosting.env.example + 6 database của .env.hosting + khóa JWT/INTERNAL_API_KEY của .env ở gốc repo
//   node BE/services/standalone/copy-to-hosting.mjs migrate áp migration mới lên 6 database của hosting (trước khi tải backend mới)
//
// Bước "db" đọc địa chỉ database đích từ BE/services/standalone/.env.hosting (tự tạo, KHÔNG đưa lên git), gồm 6 dòng:
//   USER_DATABASE_URL=postgresql://...  AFFILIATE_DATABASE_URL=...  CATALOG_DATABASE_URL=...
//   ORDERING_DATABASE_URL=...  CUSTOMER_DATABASE_URL=...  TRACKING_DATABASE_URL=...
// Database đích nên để trống: dữ liệu cũ ở đó bị ghi đè (pg_restore --clean).
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const release = path.join(here, 'release');
const DBS = { user: 'user_db', affiliate: 'affiliate_db', catalog: 'catalog_db', ordering: 'ordering_db', customer: 'customer_db', tracking: 'tracking_db' };
const PG_IMAGE = 'postgres:17-alpine';
const SOURCE = 'phucvi-postgres';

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

/** pg_dump trong container Postgres trên máy | pg_restore trong container tạm (có sẵn công cụ đúng phiên bản). */
function copyDb(db, target) {
  return new Promise((resolve, reject) => {
    const dump = spawn('docker', ['exec', SOURCE, 'sh', '-c', `pg_dump -U "$POSTGRES_USER" -Fc --no-owner --no-acl ${db}`], { stdio: ['ignore', 'pipe', 'inherit'] });
    const restore = spawn('docker', ['run', '--rm', '-i', '-e', 'PGCONNECT_TIMEOUT=20', PG_IMAGE, 'pg_restore', '--no-owner', '--no-acl', '--clean', '--if-exists', '--single-transaction', '-d', target], { stdio: ['pipe', 'inherit', 'inherit'] });
    dump.stdout.pipe(restore.stdin);
    let dumpCode = null;
    dump.on('close', (c) => { dumpCode = c; });
    restore.on('close', (c) => (c === 0 && dumpCode === 0 ? resolve() : reject(new Error(`${db}: pg_dump ${dumpCode}, pg_restore ${c}`))));
  });
}

async function copyDatabases() {
  const env = readEnvFile(path.join(here, '.env.hosting'));
  const missing = Object.keys(DBS).map((s) => `${s.toUpperCase()}_DATABASE_URL`).filter((k) => !env[k]);
  if (missing.length) throw new Error(`.env.hosting thiếu: ${missing.join(', ')}`);
  for (const [svc, db] of Object.entries(DBS)) {
    process.stdout.write(`${db} ... `);
    await copyDb(db, directUrl(env[`${svc.toUpperCase()}_DATABASE_URL`]));
    console.log('xong');
  }
}

/** Lấy thư mục ảnh ra khỏi volume Docker (qua container của service) rồi nén. */
function exportFiles() {
  fs.mkdirSync(release, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(release, '.files-'));
  const items = [
    { container: 'infra-catalog-1', from: '/data/uploads', name: 'uploads' },
    { container: 'infra-affiliate-1', from: '/data/private', name: 'private' },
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
  for (const svc of Object.keys(DBS)) {
    const key = `${svc.toUpperCase()}_DATABASE_URL`;
    if (!target[key]) throw new Error(`.env.hosting thiếu ${key}`);
    const url = directUrl(target[key]);
    values[key] = /[?&]connection_limit=/.test(url) ? url : `${url}${url.includes('?') ? '&' : '?'}connection_limit=3`;
  }
  for (const key of ['JWT_PRIVATE_KEY', 'JWT_PUBLIC_KEY', 'INTERNAL_API_KEY']) {
    if (!local[key]) throw new Error(`.env ở gốc repo thiếu ${key}`);
    values[key] = local[key];
  }
  const lines = fs.readFileSync(path.join(here, 'hosting.env.example'), 'utf8').split(/\r?\n/)
    .map((line) => { const m = line.match(/^([A-Z_]+)=$/); return m && values[m[1]] ? `${m[1]}=${values[m[1]]}` : line; });
  fs.mkdirSync(release, { recursive: true });
  const out = path.join(release, 'hosting.env');
  fs.writeFileSync(out, lines.join('\n'), { mode: 0o600 });
  console.log(`Đã tạo ${path.relative(process.cwd(), out)}: tải lên thư mục app trên hosting, đổi tên thành .env, quyền 600.`);
}

/**
 * Áp các migration còn thiếu lên 6 database của hosting (prisma migrate deploy của từng service, địa chỉ từ .env.hosting).
 * Chỉ chạy migration mới (đã áp rồi thì bỏ qua); chạy trước khi tải bản backend mới lên.
 */
function migrateHosting() {
  const env = readEnvFile(path.join(here, '.env.hosting'));
  for (const svc of Object.keys(DBS)) {
    const key = `${svc.toUpperCase()}_DATABASE_URL`;
    if (!env[key]) throw new Error(`.env.hosting thiếu ${key}`);
    const cli = path.resolve(here, '..', svc, 'node_modules', 'prisma', 'build', 'index.js');
    console.log(`\n== ${svc}`);
    const r = spawnSync(process.execPath, [cli, 'migrate', 'deploy'], { cwd: path.resolve(here, '..', svc), stdio: 'inherit', env: { ...process.env, [key]: directUrl(env[key]) } });
    if (r.status !== 0) throw new Error(`Migration của ${svc} lỗi`);
  }
}

const cmd = process.argv[2];
try {
  if (cmd === 'db') await copyDatabases();
  else if (cmd === 'files') exportFiles();
  else if (cmd === 'env') buildHostingEnv();
  else if (cmd === 'migrate') migrateHosting();
  else { console.error('Dùng: node copy-to-hosting.mjs db | files | env | migrate'); process.exit(1); }
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
