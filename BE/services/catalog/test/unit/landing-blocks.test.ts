import { describe, expect, it } from 'vitest';
import { MAX_BLOCKS, parseLandingBlocks } from '../../src/landing-pages/blocks';

const ok = (input: unknown) => {
  const r = parseLandingBlocks(input);
  if (!r.ok) throw new Error(r.errors.join('; '));
  return r.blocks;
};
const errs = (input: unknown) => {
  const r = parseLandingBlocks(input);
  return r.ok ? [] : r.errors;
};

describe('khối landing page', () => {
  it('nhận đủ 7 loại khối, cắt khoảng trắng, bỏ trường rỗng và trường lạ', () => {
    const blocks = ok([
      { type: 'hero', title: '  Quà Tết  ', eyebrow: '', ctaLabel: 'Xem quà', ctaUrl: '/search', hacker: '<script>' },
      { type: 'text', text: 'Câu chuyện', imageUrl: '/api/public/uploads/0193a2b4-0000-7000-8000-000000000000.webp', imageSide: 'left' },
      { type: 'products', productSlugs: ['Kho-Ca-Loc', 'kho-ca-loc', 'mien-ga'], limit: 4 },
      { type: 'links', items: [{ label: 'Dưới 100.000₫', linkUrl: '/search?gia=duoi-100' }] },
      { type: 'features', items: [{ title: 'Giao toàn quốc' }] },
      { type: 'testimonials', items: [{ name: 'Chị Lan', text: 'Ngon' }] },
      { type: 'cta', title: 'Đặt quà doanh nghiệp', ctaLabel: 'Gọi ngay', ctaUrl: 'tel:0972658293' },
    ]);
    expect(blocks.map((b) => b.type)).toEqual(['hero', 'text', 'products', 'links', 'features', 'testimonials', 'cta']);
    expect(blocks[0]).toEqual({ type: 'hero', title: 'Quà Tết', ctaLabel: 'Xem quà', ctaUrl: '/search' });
    expect(blocks[2]).toEqual({ type: 'products', productSlugs: ['kho-ca-loc', 'mien-ga'], limit: 4 });
  });

  it('báo lỗi theo vị trí khối và trường', () => {
    const e = errs([
      { type: 'hero', title: '' },
      { type: 'links', items: [{ label: 'A', linkUrl: 'javascript:alert(1)' }] },
    ]);
    expect(e).toContain('blocks[0].title: bắt buộc');
    expect(e.some((m) => m.startsWith('blocks[1].items[0].linkUrl'))).toBe(true);
  });

  it('từ chối loại lạ, link nguy hiểm, nút thiếu nửa, khối sản phẩm trống', () => {
    expect(errs([{ type: 'video' }])).toHaveLength(1);
    expect(errs([{ type: 'cta', title: 'x', ctaLabel: 'x', ctaUrl: '//evil.com' }])).toHaveLength(1);
    expect(errs([{ type: 'hero', title: 'x', imageUrl: 'javascript:1' }])).toHaveLength(1);
    expect(errs([{ type: 'hero', title: 'x', ctaLabel: 'Mua' }])).toHaveLength(1);
    expect(errs([{ type: 'products' }])).toHaveLength(1);
    expect(errs([{ type: 'products', categorySlug: 'Có Dấu' }]).length).toBeGreaterThan(0);
    expect(errs([{ type: 'products', productSlugs: Array.from({ length: 25 }, (_, i) => `sp-${i}`) }])).toHaveLength(1);
    expect(errs([{ type: 'features', items: [] }])).toHaveLength(1);
    expect(errs([{ type: 'text', text: 'x'.repeat(3001) }])).toHaveLength(1);
    expect(errs('không phải danh sách')).toHaveLength(1);
    expect(errs(Array.from({ length: MAX_BLOCKS + 1 }, () => ({ type: 'text', text: 'x' })))).toHaveLength(1);
  });

  it('danh sách rỗng hợp lệ (trang mới tạo)', () => {
    expect(ok([])).toEqual([]);
  });
});
