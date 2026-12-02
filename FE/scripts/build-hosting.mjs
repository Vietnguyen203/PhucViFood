// Build giao diện cho bản chạy thật trên hosting rồi nén thành FE/release/phucvi-fe.zip (chạy: pnpm hosting:fe).
// SEO_INDEX=true: bỏ thẻ noindex và tệp robots.txt chặn hết; robots.txt, sitemap.xml do backend (catalog) trả qua
// .htaccess. Muốn build chặn Google (bản thử) thì: pnpm hosting:fe -- --noindex
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const fe = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const index = !process.argv.includes('--noindex');
const vite = path.join(fe, 'node_modules', 'vite', 'bin', 'vite.js');

execFileSync(process.execPath, [vite, 'build', '--outDir', 'release/phucvi-fe', '--emptyOutDir'], {
  cwd: fe, stdio: 'inherit', env: { ...process.env, SEO_INDEX: index ? 'true' : 'false' },
});
execFileSync('python', [path.join(fe, 'scripts', 'pack_release.py')], { stdio: 'inherit' });
console.log(index ? 'Bản build cho phép Google lập chỉ mục (SEO_INDEX=true).' : 'Bản build chặn Google (noindex).');
