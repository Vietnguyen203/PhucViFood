import { describe, expect, it } from 'vitest';
import { absoluteUrl, buildShareHtml, cleanDescription, formatTitle, passPath, plainText, productDescription, sharedPath, shareTarget } from '../../src/seo/share';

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
