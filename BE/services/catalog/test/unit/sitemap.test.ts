import { describe, expect, it } from 'vitest';
import { buildRobots, buildSitemap, DISALLOWED_PATHS, MAX_URLS, STATIC_PATHS } from '../../src/seo/sitemap';

describe('sitemap.xml', () => {
  const xml = buildSitemap('https://phucvifoods.vn/', [
    { path: '/' },
    { path: '/products/mien-ga', lastmod: new Date('2026-11-30T05:00:00Z') },
    { path: '/news/bai-viet-1', lastmod: null },
  ]);

  it('đúng khung XML và địa chỉ tuyệt đối, không dư dấu / ở gốc', () => {
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain('<loc>https://phucvifoods.vn/</loc>');
    expect(xml).toContain('<loc>https://phucvifoods.vn/products/mien-ga</loc>');
    expect(xml).not.toContain('vn//');
  });
  it('lastmod chỉ có khi biết ngày, định dạng ISO', () => {
    expect(xml).toContain('<lastmod>2026-11-30T05:00:00.000Z</lastmod>');
    expect(xml.match(/<lastmod>/g)).toHaveLength(1);
  });
  it('mã hóa slug lạ và thoát ký tự XML để không phá tệp', () => {
    const odd = buildSitemap('https://x.vn', [{ path: '/products/a&b<c>' }, { path: '/news/có dấu' }]);
    expect(odd).not.toContain('a&b<c>');
    expect(odd).toContain('a%26b%3Cc%3E');
    expect(odd).toContain('/news/c%C3%B3%20d%E1%BA%A5u');
    expect(odd).not.toMatch(/&(?!amp;|lt;|gt;|quot;|apos;)/);
  });
  it('bỏ địa chỉ trùng', () => {
    const dup = buildSitemap('https://x.vn', [{ path: '/a' }, { path: '/a' }, { path: '/b' }]);
    expect(dup.match(/<url>/g)).toHaveLength(2);
  });
  it('không vượt giới hạn 50.000 địa chỉ của giao thức', () => {
    const many = buildSitemap('https://x.vn', Array.from({ length: MAX_URLS + 10 }, (_, i) => ({ path: `/p/${i}` })));
    expect(many.match(/<url>/g)).toHaveLength(MAX_URLS);
  });
  it('trang tĩnh đều bắt đầu bằng / và không nằm trong khu bị chặn', () => {
    for (const p of STATIC_PATHS) {
      expect(p.startsWith('/')).toBe(true);
      expect(DISALLOWED_PATHS.some((d) => d !== '/' && (p === d || p.startsWith(`${d}/`)))).toBe(false);
    }
  });
});

describe('robots.txt khi chưa cho lập chỉ mục (bản demo)', () => {
  it('chặn tất cả và không công bố sitemap', () => {
    const txt = buildRobots('https://phucvifoods.vn', false);
    expect(txt).toBe('User-agent: *\nDisallow: /\n');
    expect(txt).not.toContain('Sitemap');
  });
});

describe('robots.txt', () => {
  const txt = buildRobots('https://phucvifoods.vn/');
  it('cho phép trang công khai, chặn khu riêng tư, trỏ tới sitemap', () => {
    expect(txt).toContain('User-agent: *');
    expect(txt).toContain('Allow: /\n');
    for (const p of ['/admin', '/cart', '/checkout', '/account', '/orders', '/login', '/api/', '/affiliate/account']) expect(txt).toContain(`Disallow: ${p}\n`);
    expect(txt).toContain('Sitemap: https://phucvifoods.vn/sitemap.xml');
  });
  it('không chặn trang cần được lập chỉ mục', () => {
    for (const p of ['/products', '/categories', '/news', '/info']) expect(txt).not.toContain(`Disallow: ${p}\n`);
  });
});
