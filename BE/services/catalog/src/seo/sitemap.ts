/** Dựng sitemap.xml và robots.txt. Thuần hàm (không đụng database) để dễ kiểm thử. */

export interface SitemapEntry { path: string; lastmod?: Date | null }

/** Trang tĩnh luôn có trong sitemap (đúng đường dẫn của giao diện). */
export const STATIC_PATHS = ['/', '/products', '/news', '/affiliate', '/info/about', '/info/contact', '/info/shipping', '/info/returns', '/info/payment', '/info/privacy'];

/** Khu vực không cho công cụ tìm kiếm lập chỉ mục: quản trị, tài khoản, giỏ hàng, thanh toán, tra cứu đơn, đăng nhập, tìm kiếm. */
export const DISALLOWED_PATHS = [
  '/api/', '/admin', '/affiliate/account', '/affiliate/register', '/cart', '/checkout', '/account', '/orders', '/login', '/register',
  '/forgot-password', '/reset-password', '/wishlist', '/search',
];

const xmlEscape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

/** Đoạn đường dẫn (slug) được mã hóa để thành URL hợp lệ. */
export const encodePath = (path: string) => path.split('/').map((seg) => encodeURIComponent(seg)).join('/');

/** Giới hạn của giao thức sitemap: tối đa 50.000 địa chỉ mỗi tệp. */
export const MAX_URLS = 50_000;

export function buildSitemap(baseUrl: string, entries: SitemapEntry[]): string {
  const base = baseUrl.replace(/\/+$/, '');
  const seen = new Set<string>();
  const rows: string[] = [];
  for (const e of entries) {
    const loc = `${base}${encodePath(e.path)}`;
    if (seen.has(loc)) continue;
    seen.add(loc);
    const last = e.lastmod && !Number.isNaN(e.lastmod.getTime()) ? `<lastmod>${e.lastmod.toISOString()}</lastmod>` : '';
    rows.push(`<url><loc>${xmlEscape(loc)}</loc>${last}</url>`);
    if (rows.length >= MAX_URLS) break;
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows.join('\n')}\n</urlset>\n`;
}

/** `indexable` false (bản demo): chặn mọi công cụ tìm kiếm, thống nhất với thẻ noindex của giao diện build mặc định. */
export function buildRobots(baseUrl: string, indexable = true): string {
  if (!indexable) return 'User-agent: *\nDisallow: /\n';
  const base = baseUrl.replace(/\/+$/, '');
  return ['User-agent: *', 'Allow: /', ...DISALLOWED_PATHS.map((p) => `Disallow: ${p}`), '', `Sitemap: ${base}/sitemap.xml`, ''].join('\n');
}
