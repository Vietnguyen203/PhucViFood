// Liệt kê tài khoản đang hoạt động còn dùng mật khẩu mẫu của seed (Dev@123456): phải đổi trước khi chạy thật.
// In mỗi dòng một email; mã thoát 0 khi không còn tài khoản nào, 3 khi còn. Không in mật khẩu hay mã băm.
// Dùng trong pnpm stack:check (BE/infra/docker/check-prod.mjs).
import { compare } from 'bcryptjs';
import { UserStatusCode } from '@phucvi/shared-library/contracts';
import { PrismaClient } from '../../generated/client';

/** Mật khẩu mẫu của prisma/seed.ts. */
const SEED_PASSWORD = 'Dev@123456';

async function main(): Promise<number> {
  const prisma = new PrismaClient();
  try {
    const users = await prisma.user.findMany({ where: { status: UserStatusCode.ACTIVE }, select: { email: true, passwordHash: true }, orderBy: { email: 'asc' }, take: 2000 });
    const weak: string[] = [];
    for (const u of users) if (await compare(SEED_PASSWORD, u.passwordHash)) weak.push(u.email);
    for (const e of weak) console.log(e);
    return weak.length ? 3 : 0;
  } finally {
    await prisma.$disconnect();
  }
}

main().then((code) => process.exit(code), (e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
