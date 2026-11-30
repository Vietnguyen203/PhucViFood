import { describe, expect, it } from 'vitest';
import { absoluteUrl, buildTags, cleanDescription, isPrivatePath, productDescription } from './seo';

describe('mô tả gọn', () => {
  it('gộp khoảng trắng và xuống dòng', () => {
    expect(cleanDescription('  Khô   cá\n\nlóc  ')).toBe('Khô cá lóc');
  });
  it('ngắn thì giữ nguyên, dài thì cắt ở ranh giới từ và thêm dấu …', () => {
    expect(cleanDescription('Ngắn')).toBe('Ngắn');
    const long = 'từ '.repeat(100);
    const out = cleanDescription(long);
    expect(out.length).toBeLessThanOrEqual(160);
    expect(out.endsWith('…')).toBe(true);
    expect(out).not.toMatch(/\s…$/);
  });
  it('rỗng hoặc thiếu thì ra chuỗi rỗng', () => {
    expect(cleanDescription(null)).toBe('');
    expect(cleanDescription(undefined)).toBe('');
  });
});

describe('địa chỉ tuyệt đối', () => {
  it('ghép đường dẫn tương đối với địa chỉ web', () => {
    expect(absoluteUrl('/images/a.png', 'https://phucvi.vn')).toBe('https://phucvi.vn/images/a.png');
    expect(absoluteUrl('/images/a.png', 'https://phucvi.vn/')).toBe('https://phucvi.vn/images/a.png');
  });
  it('giữ nguyên link http(s)', () => {
    expect(absoluteUrl('https://cdn.example.com/x.jpg', 'https://phucvi.vn')).toBe('https://cdn.example.com/x.jpg');
  });
  it('từ chối giá trị lạ hoặc rỗng', () => {
    for (const v of [null, undefined, '', '   ', 'javascript:alert(1)', '//evil.example/x.png', 'anh.png', 'data:image/png;base64,AAA']) expect(absoluteUrl(v, 'https://phucvi.vn'), String(v)).toBeNull();
  });
});

describe('mô tả sản phẩm', () => {
  it('ưu tiên mô tả của admin', () => {
    expect(productDescription({ name: 'Miến', unit: null, price: 1, description: 'Miến gà thơm ngon' })).toBe('Miến gà thơm ngon');
  });
  it('thiếu thì ghép từ tên, quy cách, giá', () => {
    const d = productDescription({ name: 'Miến gà', unit: 'thùng', price: 500_000, description: null });
    expect(d).toContain('Miến gà (thùng)');
    expect(d).toContain('500.000');
  });
});

describe('trang riêng tư', () => {
  it.each(['/admin', '/admin/orders', '/cart', '/checkout', '/checkout/vnpay', '/account', '/orders/PV-1', '/orders', '/login', '/register', '/affiliate/register', '/affiliate/account/links', '/search', '/wishlist', '/forgot-password', '/reset-password', '/cart/'])('%s không lập chỉ mục', (p) => {
    expect(isPrivatePath(p)).toBe(true);
  });
  it.each(['/', '/products/mien-ga', '/categories/kho-ca', '/news', '/news/bai-1', '/info/about', '/affiliate', '/accounting'])('%s cho lập chỉ mục', (p) => {
    expect(isPrivatePath(p)).toBe(false);
  });
});

describe('thẻ meta', () => {
  it('có ảnh thì dùng thẻ chia sẻ ảnh lớn và ảnh tuyệt đối', () => {
    const t = buildTags({ title: 'Miến gà', description: 'Mô tả', image: '/img/a.png', type: 'product' }, 'https://phucvi.vn');
    expect(t).toContainEqual({ kind: 'property', key: 'og:image', content: 'https://phucvi.vn/img/a.png' });
    expect(t).toContainEqual({ kind: 'property', key: 'og:type', content: 'product' });
    expect(t).toContainEqual({ kind: 'name', key: 'twitter:card', content: 'summary_large_image' });
    expect(t).toContainEqual({ kind: 'property', key: 'og:title', content: 'Miến gà | Phúc Vị Foods' });
  });
  it('không mô tả thì bỏ thẻ mô tả; không ảnh thì dùng ảnh mặc định của cửa hàng', () => {
    const t = buildTags({ title: 'Tin tức' }, 'https://phucvi.vn');
    expect(t.some((x) => x.key === 'description' || x.key === 'og:description')).toBe(false);
    expect(t).toContainEqual({ kind: 'property', key: 'og:image', content: 'https://phucvi.vn/images/phuc-vi-home-hero.png' });
  });
  it('trang chủ không tên riêng vẫn có tiêu đề mặc định của cửa hàng', () => {
    const t = buildTags({ title: '' }, 'https://phucvi.vn');
    expect(t).toContainEqual({ kind: 'property', key: 'og:title', content: 'Phúc Vị Foods - Đặc sản Việt giao tận nhà' });
  });
});
