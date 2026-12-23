// Sao lưu database MariaDB trên hosting cPanel. Nằm cạnh app.js trong gói phucvi-api.zip; chạy bằng Cron Jobs mỗi ngày:
//   <đường dẫn node> /home/<tài khoản>/phucvi-api/backup.mjs
// Đọc DATABASE_URL trong .env cạnh tệp này, chạy mariadb-dump (hoặc mysqldump), nén gzip vào ~/phucvi-backups
// (ngoài thư mục web, quyền 600), kiểm tra bản vừa tạo đọc được và đủ đến dòng "Dump completed", xóa bản cũ hơn
// BACKUP_KEEP_DAYS ngày (mặc định 14), ghi tên bản mới nhất vào LAST_OK. Thành công thì không in gì (Cron chỉ gửi thư
// khi lệnh in ra chữ), lỗi thì in lý do và thoát mã 1.
// Cùng lúc nén thư mục ảnh (UPLOAD_DIR: ảnh sản phẩm, PRIVATE_DIR: ảnh CCCD) thành files-<giờ>.tar.gz, kiểm tra đọc lại được.
// Biến trong .env (tùy chọn): BACKUP_DIR (mặc định ~/phucvi-backups), BACKUP_KEEP_DAYS.
// Khôi phục vào một database TRỐNG: gunzip -c <tệp>.sql.gz | mariadb -u <user> -p <database>
// Khôi phục ảnh: tar -xzf files-<giờ>.tar.gz -C <thư mục cha của uploads/ và private/>
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const here = path.dirname(fileURLToPath(import.meta.url));

function readEnv(file) {
  const out = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

/** Chạy lệnh dump đầu tiên có trên máy, ghi ra luồng `out`. */
function dump(args, out) {
  const tryOne = (cmds) => new Promise((resolve, reject) => {
    const [cmd, ...rest] = cmds;
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => { err += d; });
    p.on('error', (e) => (e.code === 'ENOENT' && rest.length ? tryOne(rest).then(resolve, reject) : reject(e)));
    p.stdout.pipe(out);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} thoát mã ${code}: ${err.trim().slice(0, 500)}`))));
  });
  return tryOne(['mariadb-dump', 'mysqldump']);
}

/** Chạy một lệnh, lỗi thì ném kèm stderr. */
function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => { err += d; });
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} thoát mã ${code}: ${err.trim().slice(0, 500)}`))));
  });
}

/** Nén các thư mục ảnh đang có vào `final` (tar.gz) rồi đọc lại toàn bộ để chắc tệp không hỏng. Không có thư mục nào thì bỏ qua. */
async function archiveFiles(dirs, final) {
  const existing = dirs.filter((d) => fs.existsSync(d));
  if (!existing.length) return false;
  const partial = `${final}.partial`;
  try {
    await run('tar', ['-czf', partial, ...existing.flatMap((d) => ['-C', path.dirname(d), path.basename(d)])]);
    fs.chmodSync(partial, 0o600);
    await run('tar', ['-tzf', partial]);
    fs.renameSync(partial, final);
  } finally {
    fs.rmSync(partial, { force: true });
  }
  return true;
}

/** Giải nén lại cả tệp: hỏng giữa chừng thì báo lỗi; dump trọn vẹn luôn kết thúc bằng dòng "-- Dump completed". */
async function verify(file) {
  let tail = '';
  await pipeline(fs.createReadStream(file), zlib.createGunzip(), async (src) => {
    for await (const chunk of src) tail = (tail + chunk.toString('utf8')).slice(-200);
  });
  if (!tail.includes('-- Dump completed')) throw new Error(`${path.basename(file)} không có dòng "Dump completed" (dump bị cắt ngang)`);
}

async function main() {
  const env = readEnv(path.join(here, '.env'));
  if (!env.DATABASE_URL) throw new Error('.env thiếu DATABASE_URL');
  const url = new URL(env.DATABASE_URL);
  const db = decodeURIComponent(url.pathname.replace(/^\//, ''));
  const dir = env.BACKUP_DIR || path.join(os.homedir(), 'phucvi-backups');
  const keepDays = Number(env.BACKUP_KEEP_DAYS || 14);
  if (!db) throw new Error('DATABASE_URL thiếu tên database');
  if (!Number.isInteger(keepDays) || keepDays < 1) throw new Error('BACKUP_KEEP_DAYS phải là số nguyên từ 1');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });

  // Mật khẩu qua tệp cấu hình tạm (quyền 600), không đặt trên dòng lệnh để tiến trình khác không đọc được qua ps.
  const cnf = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pv-backup-')), 'my.cnf');
  const q = (v) => `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  fs.writeFileSync(cnf, `[client]\nuser=${q(decodeURIComponent(url.username))}\npassword=${q(decodeURIComponent(url.password))}\nhost=${q(url.hostname || 'localhost')}\nport=${url.port || 3306}\n`, { mode: 0o600 });

  // Giờ Việt Nam cho tên tệp (UTC+7 quanh năm).
  const stamp = new Date(Date.now() + 7 * 3600_000).toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  const final = path.join(dir, `${db}-${stamp}.sql.gz`);
  const partial = `${final}.partial`;
  try {
    const gz = zlib.createGzip({ level: 6 });
    const out = fs.createWriteStream(partial, { mode: 0o600 });
    const written = pipeline(gz, out);
    await dump([`--defaults-extra-file=${cnf}`, '--single-transaction', '--quick', '--hex-blob', '--no-tablespaces',
      '--default-character-set=utf8mb4', '--triggers', db], gz);
    await written;
    await verify(partial);
    fs.renameSync(partial, final); // chỉ tệp không có đuôi .partial mới là bản hoàn chỉnh
  } finally {
    fs.rmSync(path.dirname(cnf), { recursive: true, force: true });
    fs.rmSync(partial, { force: true });
  }
  // Ảnh chỉ nằm trên ổ hosting: mất ổ là mất ảnh nếu không sao lưu cùng database.
  const filesFinal = path.join(dir, `files-${stamp}.tar.gz`);
  const imageDirs = [env.UPLOAD_DIR, env.PRIVATE_DIR].filter(Boolean).map((d) => path.resolve(here, d));
  const archived = await archiveFiles(imageDirs, filesFinal);
  fs.writeFileSync(path.join(dir, 'LAST_OK'), `${path.basename(final)}${archived ? `\n${path.basename(filesFinal)}` : ''}\n`, { mode: 0o600 });

  const cutoff = Date.now() - keepDays * 86_400_000;
  for (const f of fs.readdirSync(dir)) {
    if (!/\.(sql|tar)\.gz(\.partial)?$/.test(f) || f === path.basename(final) || f === path.basename(filesFinal)) continue;
    const p = path.join(dir, f);
    if (fs.statSync(p).mtimeMs < cutoff) fs.rmSync(p, { force: true });
  }
  if (process.argv.includes('--verbose')) console.log(`Đã sao lưu ${final} (${(fs.statSync(final).size / 1024).toFixed(0)} KB)${archived ? `, ${filesFinal} (${(fs.statSync(filesFinal).size / 1024).toFixed(0)} KB)` : ''}`);
}

main().catch((e) => {
  console.error(`Sao lưu LỖI: ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
