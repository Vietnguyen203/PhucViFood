// Đóng gói bản monolith để đưa lên hosting cPanel (Node.js App):
//   pnpm --filter @phucvi/standalone build -- --target=debian-openssl-3.0.x   (đúng OpenSSL của máy chủ, xem `openssl version`)
//   --target=native: engine cho chính máy đang build, để chạy thử dist/app.js tại chỗ.
// Kết quả: dist/ (app.js, prisma/client, prisma/engine) và release/phucvi-api.zip.
// Trên hosting: giải nén vào thư mục app, startup file = app.js. Không cần npm install (Prisma client tự chứa runtime).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const beDir = path.resolve(here, '..', '..');
const dbPkg = path.join(beDir, 'packages', 'database');
const dist = path.join(here, 'dist');
const release = path.join(here, 'release');
// Hosting cPanel thường là CloudLinux/AlmaLinux (RHEL) hoặc Ubuntu (debian-openssl-3.0.x).
const TARGETS = ['native', 'rhel-openssl-1.0.x', 'rhel-openssl-1.1.x', 'rhel-openssl-3.0.x', 'debian-openssl-1.1.x', 'debian-openssl-3.0.x'];
const target = process.argv.find((a) => a.startsWith('--target='))?.slice('--target='.length);
if (!target || !TARGETS.includes(target)) {
  console.error(`Thiếu hoặc sai --target. Chọn một trong: ${TARGETS.join(', ')}`);
  process.exit(1);
}

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(path.join(dist, 'prisma', 'engine'), { recursive: true });

/** Chỉ giữ phần client Node cần; chuyển engine (~20 MB) sang prisma/engine để app.js trỏ PRISMA_QUERY_ENGINE_LIBRARY tới đó. */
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

// 1) Sinh MỘT Prisma client duy nhất từ BE/packages/database/prisma/schema vào dist/prisma/client.
const prismaCli = path.join(dbPkg, 'node_modules', 'prisma', 'build', 'index.js');
const tmpSchemaDir = path.join(dist, '.schema-tmp');
fs.cpSync(path.join(dbPkg, 'prisma', 'schema'), tmpSchemaDir, { recursive: true, filter: (s) => !s.includes('migrations') });
const out = path.join(dist, 'prisma', 'client').replace(/\\/g, '/');
const generator = ['generator client {', '  provider = "prisma-client-js"', `  output   = "${out}"`, `  binaryTargets = ${JSON.stringify([target])}`, '}'].join('\n');
const mainSchema = path.join(tmpSchemaDir, 'schema.prisma');
fs.writeFileSync(mainSchema, fs.readFileSync(mainSchema, 'utf8').replace(/generator client \{[^}]*\}/, generator));

execFileSync(process.execPath, [prismaCli, 'generate', '--schema', tmpSchemaDir], {
  stdio: ['ignore', 'ignore', 'inherit'],
  env: { ...process.env, DATABASE_URL: 'mysql://build:build@localhost:3306/build' },
});
fs.rmSync(tmpSchemaDir, { recursive: true, force: true });
pruneClient(path.join(dist, 'prisma', 'client'));
console.log('prisma database: xong');

// 2) Gộp mã nguồn thành một tệp. Trỏ import "../generated/client" của @phucvi/database sang ./prisma/client.
const prismaClientPlugin = {
  name: 'prisma-client-monolith',
  setup(b) {
    b.onResolve({ filter: /generated\/client$/ }, () => ({ path: './prisma/client', external: true }));
  },
};

// Gói tùy chọn mà Nest chỉ nạp khi có (trong try/catch); không dùng nên để ngoài.
const OPTIONAL = [
  '@nestjs/microservices', '@nestjs/microservices/microservices-module', '@nestjs/websockets', '@nestjs/websockets/socket-module',
  '@fastify/static', '@fastify/view', 'class-transformer/storage', 'cache-manager', '@nestjs/platform-socket.io',
  '@aws-sdk/client-s3',
];

// TOKIO_WORKER_THREADS=2, UV_THREADPOOL_SIZE=2: giới hạn luồng trên hosting dùng chung.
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
  keepNames: true,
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

fs.copyFileSync(path.join(here, 'hosting.env.example'), path.join(dist, '.env.example'));
fs.copyFileSync(path.join(here, 'backup.mjs'), path.join(dist, 'backup.mjs')); // sao lưu database bằng Cron Jobs, xem BE/docs/deploy-cpanel.md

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
            zi.external_attr = 0o100644 << 16
            zi.compress_type = zipfile.ZIP_DEFLATED
            with open(p, 'rb') as fh: z.writestr(zi, fh.read())
`, dist, zip]);
console.log(`Đã đóng gói (${target}): ${path.relative(process.cwd(), zip)} (${(fs.statSync(zip).size / 1e6).toFixed(1)} MB)`);
