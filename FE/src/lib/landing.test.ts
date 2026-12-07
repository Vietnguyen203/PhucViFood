import { describe, expect, it } from 'vitest';
import { BLOCK_TYPES, emptyBlock, groupBlockErrors, landingTarget, moveItem, paragraphs } from './landing';

describe('landing page', () => {
  it('đích bấm: trang trong, link ngoài, gọi điện; giá trị lạ không bấm được', () => {
    expect(landingTarget('/search?gia=duoi-100')).toEqual({ kind: 'internal', to: '/search?gia=duoi-100' });
    expect(landingTarget('https://zalo.me/0972658293')).toEqual({ kind: 'external', href: 'https://zalo.me/0972658293' });
    expect(landingTarget('tel:0972658293')).toEqual({ kind: 'tel', href: 'tel:0972658293' });
    for (const bad of ['javascript:alert(1)', '//evil.com', 'tel:abc', '', undefined]) expect(landingTarget(bad).kind).toBe('none');
  });

  it('chia đoạn theo dòng trống, nối dòng trong cùng đoạn', () => {
    expect(paragraphs('Một\nhai\n\n\nBa\r\n')).toEqual(['Một hai', 'Ba']);
    expect(paragraphs(undefined)).toEqual([]);
  });

  it('đổi chỗ phần tử, không ra ngoài danh sách', () => {
    expect(moveItem(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c']);
    expect(moveItem(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c']);
  });

  it('mỗi loại khối có khối trống đúng loại', () => {
    for (const t of BLOCK_TYPES) expect(emptyBlock(t).type).toBe(t);
  });

  it('lỗi backend chia theo khối, tên trường dễ đọc', () => {
    const r = groupBlockErrors(['blocks: tối đa 30 khối', 'blocks[0].title: bắt buộc', 'blocks[2].items[1].linkUrl: sai', 'blocks[2]: nút cần đủ cả chữ trên nút và đích bấm']);
    expect(r.general).toEqual(['tối đa 30 khối']);
    expect(r.byBlock[0]).toEqual(['Tiêu đề: bắt buộc']);
    expect(r.byBlock[2]).toEqual(['Mục 2 · Đích bấm: sai', 'nút cần đủ cả chữ trên nút và đích bấm']);
  });
});

describe('nhân bản landing page', () => {
  it('giữ khối, thêm "(bản sao)", luôn là bản nháp, không mang theo đường dẫn', async () => {
    const { duplicateBody } = await import('./landing');
    const blocks = [{ type: 'cta' as const, title: 'Gọi', ctaLabel: 'Gọi', ctaUrl: 'tel:0972658293' }];
    const b = duplicateBody({ title: 'Quà Tết', theme: 'TET', seoDescription: null, coverImageUrl: '/a.png', blocks });
    expect(b).toEqual({ title: 'Quà Tết (bản sao)', theme: 'TET', seoDescription: '', coverImageUrl: '/a.png', blocks, isPublished: false });
    expect(duplicateBody({ title: 'x'.repeat(200), theme: 'DEFAULT', seoDescription: null, coverImageUrl: null, blocks: [] }).title).toHaveLength(200);
  });
});

describe('xem trước: gắn sản phẩm', () => {
  const p = (slug: string) => ({ id: slug, slug, name: slug, sku: null, description: null, unit: null, price: 1, originalPrice: null, discountPercent: 0, imageUrl: null, inStock: true });
  it('chọn tay giữ thứ tự, bỏ sản phẩm không còn bán; theo danh mục dùng số mặc định', async () => {
    const { resolveBlocks, DEFAULT_CATEGORY_LIMIT } = await import('./landing');
    let asked = 0;
    const out = await resolveBlocks([
      { type: 'products', productSlugs: ['b', 'an', 'a'] },
      { type: 'products', categorySlug: 'kho' },
      { type: 'products' },
      { type: 'cta', title: 't', ctaLabel: 'l', ctaUrl: '/' },
    ], {
      bySlug: async (s) => (s === 'an' ? null : p(s)),
      byCategory: async (_c, limit) => { asked = limit; return [p('c')]; },
    });
    expect(out[0].type === 'products' && out[0].products.map((x) => x.slug)).toEqual(['b', 'a']);
    expect(asked).toBe(DEFAULT_CATEGORY_LIMIT);
    expect(out[2].type === 'products' && out[2].products).toEqual([]);
    expect(out[3]).toEqual({ type: 'cta', title: 't', ctaLabel: 'l', ctaUrl: '/' });
  });
  it('chỉ nhận đúng dạng tin nhắn xem trước', async () => {
    const { isPreviewMessage, PREVIEW_MESSAGE } = await import('./landing');
    expect(isPreviewMessage({ type: PREVIEW_MESSAGE, title: 'x', theme: 'NOEL', blocks: [] })).toBe(true);
    expect(isPreviewMessage({ type: PREVIEW_MESSAGE, title: 'x', theme: 'XMAS', blocks: [] })).toBe(false);
    expect(isPreviewMessage({ type: 'khac', title: 'x', blocks: [] })).toBe(false);
    expect(isPreviewMessage(null)).toBe(false);
  });
});

describe('mẫu landing page', () => {
  it('mẫu chỉ dùng loại khối đã biết, link hợp lệ và không có cảm nhận khách bịa sẵn', async () => {
    const { LANDING_TEMPLATES } = await import('./landingTemplates');
    const { BLOCK_TYPES, landingTarget } = await import('./landing');
    for (const t of LANDING_TEMPLATES) {
      for (const b of t.blocks) {
        expect(BLOCK_TYPES).toContain(b.type);
        expect(b.type).not.toBe('testimonials');
        const urls = [
          ...('ctaUrl' in b && b.ctaUrl ? [b.ctaUrl] : []),
          ...(b.type === 'links' ? b.items.map((i) => i.linkUrl) : []),
        ];
        for (const u of urls) expect(landingTarget(u).kind, u).not.toBe('none');
      }
    }
    expect(LANDING_TEMPLATES.map((t) => t.key)).toContain('blank');
  });
});

describe('đoạn mẫu chưa sửa', () => {
  it('tìm đúng khối còn chữ mẫu', async () => {
    const { LANDING_TEMPLATES, placeholderBlocks, PLACEHOLDER_MARK } = await import('./landingTemplates');
    const tet = LANDING_TEMPLATES.find((t) => t.key === 'tet')!;
    expect(placeholderBlocks(tet.blocks)).toEqual([0, 1, 2]);
    expect(placeholderBlocks([{ type: 'text', text: `${PLACEHOLDER_MARK} x` }, { type: 'text', text: 'Đã sửa' }])).toEqual([0]);
  });
});
