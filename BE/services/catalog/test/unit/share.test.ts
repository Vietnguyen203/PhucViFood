import { describe, expect, it } from 'vitest';
import { absoluteUrl, buildPageHtml, buildShareHtml, cleanDescription, formatTitle, passPath, plainText, productDescription, sharedPath, shareTarget, SEARCH_BOT_UA, pageTarget, infoDescription } from '../../src/seo/share';

describe('trang xem trước cho bot chia sẻ link', () => {
  it('nhận đúng trang được chia sẻ, kể cả link CTV /r/{mã}?to=...', () => {
    expect(shareTarget('/products/mien-ga')).toEqual({ kind: 'product', slug: 'mien-ga' });
    expect(shareTarget('/products/Mien-Ga/')).toEqual({ kind: 'product', slug: 'mien-ga' });
    expect(shareTarget('/news/bai-1')).toEqual({ kind: 'article', slug: 'bai-1' });
    expect(shareTarget('/landing/qua-tet')).toEqual({ kind: 'landing', slug: 'qua-tet' });
    expect(shareTarget('/r/ABC', '/products/mien-ga')).toEqual({ kind: 'product', slug: 'mien-ga' });
    expect(shareTarget('/r/ABC')).toEqual({ kind: 'other' });
    expect(shareTarget('/r/ABC', 'https://evil.example/products/x')).toEqual({ kind: 'other' });
    expect(shareTarget('/products/a%2Fb')).toEqual({ kind: 'other' });
    expect(shareTarget('/products/%E0%A4%A')).toEqual({ kind: 'other' }); // mã % hỏng
    expect(shareTarget('/admin')).toEqual({ kind: 'other' });
  });

  it('tiêu đề, mô tả, ảnh theo đúng quy tắc của giao diện', () => {
    expect(formatTitle('Miến gà')).toBe('Miến gà | Phúc Vị Foods');
    expect(formatTitle(null)).toBe('Phúc Vị Foods - Hương Vị Của Hạnh Phúc');
    expect(plainText('## Giới thiệu\n- **Ngon** và _rẻ_')).toBe('Giới thiệu\nNgon và rẻ');
    expect(productDescription({ name: 'Miến gà', unit: 'Thùng 6 hộp', price: 390000, description: null })).toBe(
      'Mua Miến gà (Thùng 6 hộp) giá 390.000₫, giao tận nhà. Đặc sản Việt tuyển chọn từ Phúc Vị Foods.',
    );
    const long = cleanDescription('chữ '.repeat(80));
    expect(long.length).toBeLessThanOrEqual(160);
    expect(long.endsWith('…')).toBe(true);
    expect(absoluteUrl('/api/public/uploads/a.webp', 'https://shop.vn/')).toBe('https://shop.vn/api/public/uploads/a.webp');
    expect(absoluteUrl('https://cdn.vn/a.jpg', 'https://shop.vn')).toBe('https://cdn.vn/a.jpg');
    expect(absoluteUrl('//cdn.vn/a.jpg', 'https://shop.vn')).toBeNull();
  });

  it('giữ nguyên link CTV khi chia sẻ (bỏ pv, fbclid, tham số path nội bộ)', () => {
    const shared = sharedPath('/r/ABC', { path: '/r/ABC', to: '/products/mien-ga', c: 'zalo', pv: '1', fbclid: 'x', arr: ['a'] });
    expect(shared).toBe('/r/ABC?to=%2Fproducts%2Fmien-ga&c=zalo');
    expect(passPath(shared)).toBe('/r/ABC?to=%2Fproducts%2Fmien-ga&c=zalo&pv=1');
    expect(passPath('/products/x')).toBe('/products/x?pv=1');
  });

  it('HTML có đủ thẻ og và thoát ký tự đặc biệt (không chèn được mã)', () => {
    const html = buildShareHtml({
      title: 'Set "Tết" <b>', description: 'Mô tả & quà', image: 'https://shop.vn/a.jpg', type: 'product',
      url: 'https://shop.vn/products/set', passPath: '/products/set?pv=1"</script><script>alert(1)//',
    });
    expect(html).toContain('<meta property="og:title" content="Set &quot;Tết&quot; &lt;b&gt;">');
    expect(html).toContain('<meta property="og:description" content="Mô tả &amp; quà">');
    expect(html).toContain('<meta property="og:image" content="https://shop.vn/a.jpg">');
    expect(html).toContain('<meta property="og:url" content="https://shop.vn/products/set">');
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image">');
    expect(html).not.toContain('</script><script>alert');
    expect(html).toContain('\\u003c/script>');
  });
});

describe('trang cho bot tìm kiếm (index.html điền sẵn meta)', () => {
  const index = `<!doctype html>
<html lang="vi">
  <head>
    <meta charset="UTF-8" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Phúc Vị Foods" />
    <title>Phúc Vị Foods - Hương Vị Của Hạnh Phúc</title>
    <meta name="description" content="Mặc định">
    <meta property="og:title" content="Mặc định">
    <script type="module" crossorigin src="/assets/index-abc.js"></script>
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>`;
  const page = {
    title: 'Bò men tỏi | Phúc Vị Foods', heading: 'Bò men tỏi <ngon>', description: 'Mô tả & "quà"', image: 'https://shop.vn/a.jpg',
    type: 'product' as const, url: 'https://shop.vn/products/bo-men-toi', price: '339.000₫',
  };

  it('thay tiêu đề, meta mặc định bằng meta của trang, thêm canonical; giữ script của web', () => {
    const html = buildPageHtml(index, page)!;
    expect(html).toContain('<title>Bò men tỏi | Phúc Vị Foods</title>');
    expect(html).not.toContain('Mặc định');
    expect(html.match(/og:site_name/g)).toHaveLength(1);
    expect(html.match(/og:type/g)).toHaveLength(1);
    expect(html).toContain('<meta property="og:type" content="product">');
    expect(html).toContain('<meta name="description" content="Mô tả &amp; &quot;quà&quot;">');
    expect(html).toContain('<link rel="canonical" href="https://shop.vn/products/bo-men-toi">');
    expect(html).toContain('<script type="module" crossorigin src="/assets/index-abc.js"></script>');
  });

  it('nội dung chính nằm trong #root (React thay khi chạy), thoát ký tự đặc biệt', () => {
    const html = buildPageHtml(index, page)!;
    expect(html).toContain('<div id="root"><main><h1>Bò men tỏi &lt;ngon&gt;</h1><img src="https://shop.vn/a.jpg" alt="Bò men tỏi &lt;ngon&gt;"><p>Mô tả &amp; &quot;quà&quot;</p><p>Giá: 339.000₫</p></main></div>');
    expect(html).not.toContain('<ngon>');
  });

  it('mẫu index.html lạ (không có #root rỗng hay <title>) thì không dựng', () => {
    expect(buildPageHtml(index.replace('<div id="root"></div>', '<div id="app"></div>'), page)).toBeNull();
    expect(buildPageHtml(index.replace(/<title>[^<]*<\/title>/, ''), page)).toBeNull();
  });

  it('nhận đúng bot tìm kiếm, không nhận trình duyệt hay bot chia sẻ', () => {
    expect(SEARCH_BOT_UA.test('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)')).toBe(true);
    expect(SEARCH_BOT_UA.test('Mozilla/5.0 (compatible; Google-InspectionTool/1.0;)')).toBe(true);
    expect(SEARCH_BOT_UA.test('Mozilla/5.0 (compatible; coccocbot-web/1.0)')).toBe(true);
    expect(SEARCH_BOT_UA.test('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36')).toBe(false);
    expect(SEARCH_BOT_UA.test('facebookexternalhit/1.1')).toBe(false);
  });

  it('trang danh sách có khối link tới trang con (thoát ký tự)', () => {
    const html = buildPageHtml(index, { ...page, price: undefined, image: null, links: [{ href: '/products/a', text: 'Bò <khô>' }, { href: '/products/b', text: 'Miến' }] })!;
    expect(html).toContain('<ul><li><a href="/products/a">Bò &lt;khô&gt;</a></li><li><a href="/products/b">Miến</a></li></ul>');
  });

  it('nhận dạng trang: danh sách, danh mục, thông tin, CTV và trang chi tiết', () => {
    expect(pageTarget('/products')).toEqual({ kind: 'products' });
    expect(pageTarget('/news/')).toEqual({ kind: 'news' });
    expect(pageTarget('/affiliate')).toEqual({ kind: 'affiliate' });
    expect(pageTarget('/categories/thuc-pham-che-bien')).toEqual({ kind: 'category', slug: 'thuc-pham-che-bien' });
    expect(pageTarget('/info/about')).toEqual({ kind: 'info', slug: 'about' });
    expect(pageTarget('/info/khong-co')).toEqual({ kind: 'other' });
    expect(pageTarget('/products/bo-men-toi')).toEqual({ kind: 'product', slug: 'bo-men-toi' });
    expect(pageTarget('/cart')).toEqual({ kind: 'other' });
  });

  it('mô tả trang thông tin: bỏ định dạng và cú pháp link (giống FE)', () => {
    expect(infoDescription('## Cam kết\n- **Đóng gói kỹ**, xem [Liên hệ](/info/contact).')).toBe('Cam kết Đóng gói kỹ, xem Liên hệ.');
  });
});
