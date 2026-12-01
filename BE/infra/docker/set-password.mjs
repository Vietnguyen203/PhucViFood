// Đổi mật khẩu một tài khoản đang chạy trong Docker: pnpm stack:set-password admin@phucvifoods.vn
// Hỏi mật khẩu hai lần, không hiện ký tự gõ; mật khẩu chuyển qua stdin vào container user (không nằm trong tham số lệnh).
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';

const email = (process.argv[2] ?? '').trim();
if (!email) { console.error('Dùng: pnpm stack:set-password <email>'); process.exit(2); }

/** Hỏi một dòng mà không hiện ký tự gõ ra màn hình. */
function askHidden(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(question)) process.stdout.write(s); };
    rl.question(question, (answer) => { rl.close(); process.stdout.write('\n'); resolve(answer); });
  });
}

const first = await askHidden(`Mật khẩu mới cho ${email}: `);
const second = await askHidden('Nhập lại: ');
if (first !== second) { console.error('Hai lần nhập không khớp, chưa đổi gì.'); process.exit(2); }

const r = spawnSync(
  'docker',
  ['compose', '--env-file', '.env', '-f', 'BE/infra/docker-compose.yml', '--profile', 'app', 'exec', '-T', '-w', '/app/BE/services/user', 'user', 'node', 'node_modules/tsx/dist/cli.mjs', 'src/cli/set-password.ts', email],
  { input: first, stdio: ['pipe', 'inherit', 'inherit'] },
);
process.exit(r.status ?? 1);
