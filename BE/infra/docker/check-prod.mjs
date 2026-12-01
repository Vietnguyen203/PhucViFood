// Kiểm tra trước khi chạy thật: đọc .env ở gốc repo và hỏi các container đang chạy.
// Chạy: pnpm stack:check     (mã thoát 1 khi còn mục bắt buộc phải sửa; mục "nên" chỉ cảnh báo)
// Không in giá trị bí mật nào, chỉ nói thiếu hay chưa đạt.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

/** Đọc .env đơn giản: KEY=VALUE mỗi dòng, bỏ dòng trống và chú thích, bỏ dấu nháy bao ngoài. */
function readEnv(path) {
  const env = {};
  if (!existsSync(path)) return env;
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!m) continue;
    env[m[1]] = m[2].replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1');
  }
  return env;
}

const env = readEnv('.env');
const must = [];
const should = [];
const ok = [];
const v = (k, def = '') => (env[k] ?? def).trim();
const isLocal = (u) => /localhost|127\.0\.0\.1|192\.168\.|^:\d+$/.test(u);

// ── Bí mật
if (!v('JWT_PRIVATE_KEY') || !v('JWT_PUBLIC_KEY')) must.push('Thiếu JWT_PRIVATE_KEY / JWT_PUBLIC_KEY (pnpm jwt:keygen)');
else ok.push('Có khóa JWT');
if (v('INTERNAL_API_KEY').length < 24) must.push('INTERNAL_API_KEY phải từ 24 ký tự');
else ok.push('INTERNAL_API_KEY đủ dài');
for (const [k, def] of [['POSTGRES_PASSWORD', 'postgres'], ['RABBITMQ_PASSWORD', 'phucvi']]) {
  const val = v(k, def);
  if (!val || val === def || val.length < 12) must.push(`${k} đang là mặc định hoặc ngắn hơn 12 ký tự`);
  else ok.push(`${k} đã đặt riêng`);
}

// ── Địa chỉ
const site = v('SITE_ADDRESS', ':80');
if (isLocal(site)) should.push(`SITE_ADDRESS đang là "${site}": đặt tên miền để Caddy tự lấy HTTPS (dùng Cloudflare Tunnel thì có thể giữ :80)`);
else ok.push(`SITE_ADDRESS = ${site}`);
const base = v('PUBLIC_BASE_URL', 'http://localhost');
if (isLocal(base) || !base.startsWith('https://')) must.push(`PUBLIC_BASE_URL phải là https://tên-miền (link trong thư, sitemap đang trỏ về "${base}")`);
else ok.push(`PUBLIC_BASE_URL = ${base}`);
if (v('RATE_LIMIT_ENABLED', 'true') === 'false') must.push('RATE_LIMIT_ENABLED=false: bật lại giới hạn tốc độ');
if (v('SEO_INDEX', 'false') !== 'true') should.push('SEO_INDEX chưa bật: Google sẽ không lập chỉ mục (đặt true rồi pnpm stack:up)');
else ok.push('SEO_INDEX bật');

// ── Thư
const host = v('SMTP_HOST', 'mailpit');
if (v('MAIL_TRANSPORT', 'smtp') !== 'smtp' || ['mailpit', 'localhost', '127.0.0.1', ''].includes(host)) must.push('Thư đang vào Mailpit: đặt SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_SECURE của nhà cung cấp thư thật');
else ok.push(`Gửi thư qua ${host}`);
if (!/@/.test(v('MAIL_FROM'))) should.push('MAIL_FROM chưa đặt (mặc định no-reply@phucvifoods.vn phải là địa chỉ của tên miền bạn sở hữu)');

// ── VNPay
const tmn = v('VNPAY_TMN_CODE'); const secret = v('VNPAY_HASH_SECRET');
if (!tmn && !secret) should.push('VNPay đang tắt (chưa có VNPAY_TMN_CODE, VNPAY_HASH_SECRET): khách chỉ thấy COD và chuyển khoản');
else if (!tmn || !secret) must.push('VNPay chỉ có một trong hai khóa: đặt đủ VNPAY_TMN_CODE và VNPAY_HASH_SECRET');
else if (/sandbox/.test(v('VNPAY_URL', 'sandbox'))) should.push('VNPay đang dùng cổng sandbox (tiền thử): đổi VNPAY_URL và khóa thật khi bán thật');
else ok.push('VNPay dùng cổng thật');

// ── Theo dõi
if (!/@/.test(v('ALERT_EMAIL'))) should.push('ALERT_EMAIL chưa đặt: hệ thống sập sẽ không có thư báo');
else ok.push(`Báo động gửi tới ${v('ALERT_EMAIL')}`);

// ── Hỏi các container đang chạy
const compose = ['compose', '--env-file', '.env', '-f', 'BE/infra/docker-compose.yml', '--profile', 'app'];
const exec = (args, input) => spawnSync('docker', [...compose, 'exec', '-T', ...args], { encoding: 'utf8', input });
const weak = exec(['-w', '/app/BE/services/user', 'user', 'node', 'node_modules/tsx/dist/cli.mjs', 'src/cli/find-default-passwords.ts']);
if (weak.status === 3) must.push(`Tài khoản còn mật khẩu mẫu Dev@123456: ${weak.stdout.trim().split(/\r?\n/).join(', ')} (pnpm stack:set-password <email>, hoặc khóa tài khoản trong trang Tài khoản)`);
else if (weak.status === 0) ok.push('Không tài khoản nào còn mật khẩu mẫu');
else should.push('Không kiểm tra được mật khẩu mẫu (stack chưa chạy? pnpm stack:up)');

// Mật khẩu Postgres trong .env chỉ có tác dụng lúc tạo volume lần đầu; đổi sau đó thì phải ALTER USER, nếu không service không kết nối được.
const pg = exec(['-e', `PGPASSWORD=${v('POSTGRES_PASSWORD', 'postgres')}`, 'postgres', 'psql', '-h', '127.0.0.1', '-U', v('POSTGRES_USER', 'postgres'), '-d', 'postgres', '-Atc', 'select 1']);
if (pg.status === 0) ok.push('Mật khẩu Postgres trong .env khớp với database');
else if (pg.status !== null) must.push('Mật khẩu Postgres trong .env KHÁC mật khẩu thật của database (đổi POSTGRES_PASSWORD sau khi đã tạo volume): chạy ALTER USER trong Postgres, xem BE/docs/deploy.md');

const lastOk = existsSync('backups/LAST_OK') ? readFileSync('backups/LAST_OK', 'utf8').trim() : '';
if (!lastOk) should.push('Chưa có bản sao lưu nào (pnpm stack:backup để sao lưu ngay)');
else ok.push(`Bản sao lưu gần nhất: ${lastOk}`);

const print = (title, list, mark) => { if (list.length) { console.log(`\n${title}`); for (const x of list) console.log(`  ${mark} ${x}`); } };
print('Đã ổn', ok, '✓');
print('Nên làm', should, '!');
print('PHẢI SỬA trước khi chạy thật', must, '✗');
console.log(must.length ? `\nCòn ${must.length} mục phải sửa.` : '\nKhông còn mục bắt buộc nào.');
process.exit(must.length ? 1 : 0);
