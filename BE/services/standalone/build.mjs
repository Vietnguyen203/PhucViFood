// Đóng gói bản chạy gộp để đưa lên hosting cPanel (Node.js App):
//   pnpm --filter @phucvi/standalone build -- --target=rhel-openssl-1.1.x   (đúng OpenSSL của máy chủ, xem `openssl version`)
//   --target=native: engine cho chính máy đang build, để chạy thử dist/app.js tại chỗ.
// Kết quả: dist/ (app.js, prisma/<service>, prisma/engine) và release/phucvi-api.zip.
// Trên hosting: giải nén vào thư mục app, startup file = app.js. Không cần npm install (Prisma client tự chứa runtime).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const servicesDir = path.resolve(here, '..');
const dist = path.join(here, 'dist');
const release = path.join(here, 'release');
const PRISMA_SERVICES = ['user', 'affiliate', 'catalog', 'ordering', 'customer', 'tracking'];
// Hosting cPanel thường là CloudLinux/AlmaLinux (RHEL): OpenSSL 1.1 -> rhel-openssl-1.1.x, OpenSSL 3 -> rhel-openssl-3.0.x.
const TARGETS = ['native', 'rhel-openssl-1.0.x', 'rhel-openssl-1.1.x', 'rhel-openssl-3.0.x', 'debian-openssl-1.1.x', 'debian-openssl-3.0.x'];
const target = process.argv.find((a) => a.startsWith('--target='))?.slice('--target='.length);
if (!target || !TARGETS.includes(target)) {
  console.error(`Thiếu hoặc sai --target. Chọn một trong: ${TARGETS.join(', ')}`);
  process.exit(1);
}

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(path.join(dist, 'prisma', 'engine'), { recursive: true });

/**
 * Chỉ giữ phần client Node cần (index.js + runtime/library.js...). Engine (~20 MB) giống hệt nhau giữa các service nên
 * chuyển về một bản chung ở prisma/engine; app.js trỏ PRISMA_QUERY_ENGINE_LIBRARY tới đó.
 */
function pruneClient(dir) {
  const keep = new Set(['index.js', 'default.js', 'client.js', 'package.json', 'schema.prisma', 'runtime']);
  const engineDir = path.join(dist, 'prisma', 'engine');
  for (const f of fs.readdirSync(dir)) {
    const full = path.join(dir, f);
    if (/query_engine.*\.node$/.test(f)) {
      if (!fs.existsSync(path.join(engineDir, f))) fs.renameSync(full, path.join(engineDir, f));
      else fs.rmSync(full);
    } else if (!keep.has(f)) fs.rmSync(full, { recursive: true, force: true });
  }
  for (const f of fs.readdirSync(path.join(dir, 'runtime'))) if (f !== 'library.js') fs.rmSync(path.join(dir, 'runtime', f));
}

// 1) Sinh Prisma client của từng service vào dist/prisma/<service>, engine đúng máy chủ.
const prismaCli = path.join(servicesDir, 'user', 'node_modules', 'prisma', 'build', 'index.js');
for (const svc of PRISMA_SERVICES) {
  const schemaSrc = path.join(servicesDir, svc, 'prisma', 'schema.prisma');
  const out = path.join(dist, 'prisma', svc).replace(/\\/g, '/');
  const generator = ['generator client {', '  provider = "prisma-client-js"', `  output   = "${out}"`, `  binaryTargets = ${JSON.stringify([target])}`, '}'].join('\n');
  const schema = fs.readFileSync(schemaSrc, 'utf8').replace(/generator client \{[^}]*\}/, generator);
  const tmp = path.join(dist, `.schema-${svc}.prisma`);
  fs.writeFileSync(tmp, schema);
  execFileSync(process.execPath, [prismaCli, 'generate', '--schema', tmp], {
    stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...process.env, [`${svc.toUpperCase()}_DATABASE_URL`]: 'postgresql://build:build@localhost:5432/build' },
  });
  fs.rmSync(tmp);
  pruneClient(path.join(dist, 'prisma', svc));
  console.log(`prisma ${svc}: xong`);
}

// 2) Gộp mã nguồn thành một tệp. Prisma client để ngoài (cần nằm thành thư mục), trỏ import "../../generated/client" về ./prisma/<service>.
const prismaClientPlugin = {
  name: 'prisma-client-per-service',
  setup(b) {
    b.onResolve({ filter: /generated\/client$/ }, (args) => {
      const m = args.importer.replace(/\\/g, '/').match(/\/services\/([a-z]+)\//);
      if (!m || !PRISMA_SERVICES.includes(m[1])) return null;
      return { path: `./prisma/${m[1]}`, external: true };
    });
  },
};

// Gói tùy chọn mà Nest chỉ nạp khi có (trong try/catch); không dùng nên để ngoài.
const OPTIONAL = [
  '@nestjs/microservices', '@nestjs/microservices/microservices-module', '@nestjs/websockets', '@nestjs/websockets/socket-module',
  '@fastify/static', '@fastify/view', 'class-transformer/storage', 'cache-manager', '@nestjs/platform-socket.io',
  // unzipper (qua exceljs) chỉ require khi mở file zip từ S3 (Open.s3_v3); web không dùng.
  '@aws-sdk/client-s3',
];

// Trỏ mọi Prisma client tới engine dùng chung (nếu môi trường chưa đặt sẵn).
// TOKIO_WORKER_THREADS: engine Prisma mặc định mở số luồng bằng số nhân CPU (máy chủ hosting có 96 nhân); hosting dùng
// chung giới hạn số luồng nên engine sập ("PANIC: timer has gone away"). 2 luồng là đủ cho lượng truy cập nhỏ.
// UV_THREADPOOL_SIZE: hosting đếm cả luồng vào "Number of Processes" (giới hạn 100); bể luồng của Node mặc định 4, hạ còn 2
// (đặt ở đây vì phải có trước lần dùng bể luồng đầu tiên).
const banner = `(() => { if (!process.env.TOKIO_WORKER_THREADS) process.env.TOKIO_WORKER_THREADS = '2'; if (!process.env.UV_THREADPOOL_SIZE) process.env.UV_THREADPOOL_SIZE = '2'; const p = require('path'), fs = require('fs'); const d = p.join(__dirname, 'prisma', 'engine');
  const f = fs.existsSync(d) && fs.readdirSync(d).find((x) => x.endsWith('.node'));
  if (f && !process.env.PRISMA_QUERY_ENGINE_LIBRARY) process.env.PRISMA_QUERY_ENGINE_LIBRARY = p.join(d, f); })();`;

await build({
  entryPoints: [path.join(here, 'src', 'main.ts')],
  outfile: path.join(dist, 'app.js'),
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  keepNames: true, // Nest và log dùng tên lớp
  minify: false,
  tsconfig: path.join(here, 'tsconfig.json'),
  external: OPTIONAL,
  plugins: [prismaClientPlugin],
  banner: { js: banner },
  logLevel: 'warning',
  legalComments: 'none',
});

// 3) package.json cho hosting (không có dependency: mọi thứ đã gộp vào app.js và prisma/).
fs.writeFileSync(path.join(dist, 'package.json'), JSON.stringify({
  name: 'phucvi-api', private: true, main: 'app.js', scripts: { start: 'node app.js' }, engines: { node: '>=20' },
}, null, 2) + '\n');

// Mẫu cấu hình: người triển khai chép thành .env cạnh app.js trên hosting.
fs.copyFileSync(path.join(here, 'hosting.env.example'), path.join(dist, '.env.example'));

// 4) Nén (đường dẫn dùng "/" để giải nén đúng trên Linux).
fs.mkdirSync(release, { recursive: true });
const zip = path.join(release, 'phucvi-api.zip');
fs.rmSync(zip, { force: true });
execFileSync('python', ['-c', `
import os, sys, zipfile
root, out = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    for d, _, files in os.walk(root):
        for f in files:
            p = os.path.join(d, f)
            zi = zipfile.ZipInfo.from_file(p, os.path.relpath(p, root).replace(os.sep, '/'))
            zi.external_attr = 0o100644 << 16  # quyền 644 khi giải nén trên Linux (mặc định zip từ Windows ra 666)
            zi.compress_type = zipfile.ZIP_DEFLATED
            with open(p, 'rb') as fh: z.writestr(zi, fh.read())
`, dist, zip]);
console.log(`Đã đóng gói (${target}): ${path.relative(process.cwd(), zip)} (${(fs.statSync(zip).size / 1e6).toFixed(1)} MB)`);
