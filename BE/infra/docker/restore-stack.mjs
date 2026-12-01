// Khôi phục toàn bộ dữ liệu (6 database + ảnh tải lên) từ một bản sao lưu trong thư mục backups.
// CẢNH BÁO: GHI ĐÈ dữ liệu hiện tại. Chạy: pnpm stack:restore 20261201-020000   (thêm --yes để bỏ câu hỏi xác nhận)
// Các bước: kiểm tra bản sao lưu mở được -> dừng service -> khôi phục -> bật lại service.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';

const compose = ['compose', '--env-file', '.env', '-f', 'BE/infra/docker-compose.yml', '--profile', 'app'];
const SERVICES = ['gateway', 'user', 'catalog', 'ordering', 'customer', 'affiliate', 'tracking'];
const args = process.argv.slice(2);
const name = args.find((a) => !a.startsWith('--'));
const yes = args.includes('--yes');

const run = (extra, opts = {}) => spawnSync('docker', [...compose, ...extra], { stdio: 'inherit', ...opts }).status === 0;

const available = existsSync('backups') ? readdirSync('backups').filter((d) => /^\d{8}-\d{6}$/.test(d)).sort() : [];
if (!name || !available.includes(name)) {
  console.error(name ? `Không có bản sao lưu "${name}".` : 'Thiếu tên bản sao lưu.');
  console.error(available.length ? `Các bản có sẵn (mới nhất cuối):\n  ${available.join('\n  ')}` : 'Thư mục backups chưa có bản nào (pnpm stack:backup để sao lưu ngay).');
  process.exit(2);
}

console.log(`== Kiểm tra bản ${name} trước khi khôi phục`);
if (!run(['exec', '-T', 'backup', '/bin/sh', '/backup.sh', 'verify', name])) { console.error('Bản sao lưu có lỗi, không khôi phục.'); process.exit(1); }

if (!yes) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`\nToàn bộ dữ liệu hiện tại (đơn, khách, hoa hồng, ảnh...) sẽ bị THAY bằng bản ${name}. Gõ "khoi phuc" để tiếp tục: `);
  rl.close();
  if (answer.trim().toLowerCase() !== 'khoi phuc') { console.log('Đã hủy, không thay đổi gì.'); process.exit(0); }
}

console.log('\n== Dừng các service');
if (!run(['stop', ...SERVICES])) process.exit(1);
let ok = false;
try {
  console.log('\n== Khôi phục');
  ok = run(['exec', '-T', 'backup', '/bin/sh', '/backup.sh', 'restore', name]);
} finally {
  console.log('\n== Bật lại các service');
  run(['start', ...SERVICES]);
}
process.exit(ok ? 0 : 1);
