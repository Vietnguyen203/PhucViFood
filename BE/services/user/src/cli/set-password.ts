// Đặt mật khẩu mới cho một tài khoản (admin, CTV, khách) từ dòng lệnh, ví dụ để thay mật khẩu mẫu Dev@123456 trước khi chạy thật.
// Mật khẩu đọc từ stdin (không nằm trong tham số dòng lệnh để không lộ trong lịch sử lệnh hay danh sách tiến trình).
// Đăng xuất mọi phiên đang mở của tài khoản đó (thu hồi refresh token).
// Chạy trong Docker: pnpm stack:set-password <email>   ·   ngoài Docker: echo "MatKhau123" | pnpm --filter @phucvi/user exec tsx src/cli/set-password.ts <email>
import { hash } from 'bcryptjs';
import { PrismaClient } from '../../generated/client';
import { passwordPolicyIssues } from '../auth/password';

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of process.stdin) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '');
}

async function main(): Promise<number> {
  const email = (process.argv[2] ?? '').trim().toLowerCase();
  if (!email) { console.error('Thiếu email. Dùng: set-password.ts <email> (mật khẩu đưa vào stdin)'); return 2; }
  const password = await readStdin();
  const issues = passwordPolicyIssues(password);
  if (issues.length) { console.error(`Mật khẩu chưa đạt: ${issues.join('; ')}`); return 2; }

  const prisma = new PrismaClient();
  try {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) { console.error(`Không có tài khoản ${email}`); return 1; }
    const rounds = Number(process.env.BCRYPT_ROUNDS ?? 12);
    const now = new Date();
    await prisma.$transaction([
      prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hash(password, Number.isInteger(rounds) && rounds >= 4 && rounds <= 15 ? rounds : 12) } }),
      prisma.refreshToken.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: now } }),
    ]);
    console.log(`Đã đổi mật khẩu cho ${email} và đăng xuất mọi phiên đang mở.`);
    return 0;
  } finally {
    await prisma.$disconnect();
  }
}

main().then((code) => process.exit(code), (e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
