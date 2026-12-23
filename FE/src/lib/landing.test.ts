import { describe, expect, it } from 'vitest';
import { BLOCK_TYPES, blocksForSave, checkRequired, describeIssue, dropEmptyButtons, dropIndex, emptyBlock, landingTarget, moveItem, moveTo, parseBlockIssues, type LandingBlock } from './landing';

describe('landing page', () => {
  it('đích bấm: trang trong, link ngoài, gọi điện; giá trị lạ không bấm được', () => {
    expect(landingTarget('/search?gia=duoi-100')).toEqual({ kind: 'internal', to: '/search?gia=duoi-100' });
    expect(landingTarget('https://zalo.me/0868506166')).toEqual({ kind: 'external', href: 'https://zalo.me/0868506166' });
    expect(landingTarget('tel:0868506166')).toEqual({ kind: 'tel', href: 'tel:0868506166' });
    for (const bad of ['javascript:alert(1)', '//evil.com', 'tel:abc', '', undefined]) expect(landingTarget(bad).kind).toBe('none');
  });

  it('đổi chỗ phần tử, không ra ngoài danh sách', () => {
    expect(moveItem(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c']);
    expect(moveItem(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c']);
  });

  it('mỗi loại khối có khối trống đúng loại', () => {
    for (const t of BLOCK_TYPES) expect(emptyBlock(t).type).toBe(t);
  });

  it('lỗi backend: gắn đúng khối và ô, lỗi cả khối gắn về ô liên quan; tên trường dễ đọc', () => {
    const blocks: LandingBlock[] = [{ type: 'hero', title: '', layout: 'cover' }, { type: 'text', text: 'x' }, { type: 'cta', title: 'A', ctaLabel: '', ctaUrl: '/x' }];
    const r = parseBlockIssues(['blocks: tối đa 30 khối', 'blocks[0].title: bắt buộc', 'blocks[0]: kiểu ảnh tràn cần có ảnh', 'blocks[2].items[1].linkUrl: sai', 'blocks[2]: nút cần đủ cả chữ trên nút và đích bấm', 'blocks[1]: lỗi lạ'], blocks);
    expect(r.general).toEqual(['tối đa 30 khối']);
    expect(r.issues).toEqual([
      { block: 0, path: 'title', message: 'bắt buộc' },
      { block: 0, path: 'imageUrl', message: 'kiểu ảnh tràn cần có ảnh' },
      { block: 2, path: 'items[1].linkUrl', message: 'sai' },
      { block: 2, path: 'ctaLabel', message: 'nút cần đủ cả chữ trên nút và đích bấm' },
      { block: 1, path: '', message: 'lỗi lạ' },
    ]);
    expect(r.issues.map(describeIssue)).toEqual(['Tiêu đề: bắt buộc', 'Ảnh: kiểu ảnh tràn cần có ảnh', 'Mục 2 · Đích bấm: sai', 'Chữ trên nút: nút cần đủ cả chữ trên nút và đích bấm', 'lỗi lạ']);
  });

  it('kiểm tra trường bắt buộc ngay ở trình duyệt, theo thứ tự khối', () => {
    const blocks: LandingBlock[] = [
      { type: 'hero', title: ' ', layout: 'cover', ctaLabel: 'Xem' },
      { type: 'products', productSlugs: [] },
      { type: 'links', items: [{ label: 'A', linkUrl: '' }] },
      { type: 'letter', text: 'Thư' },
      { type: 'cta', title: 'Gọi', ctaLabel: 'Gọi', ctaUrl: 'tel:0868506166' },
    ];
    expect(checkRequired(blocks)).toEqual([
      { block: 0, path: 'title', message: 'bắt buộc' },
      { block: 0, path: 'ctaUrl', message: 'nút cần đủ cả chữ trên nút và đích bấm' },
      { block: 2, path: 'items[0].linkUrl', message: 'bắt buộc' },
    ]);
    // Chữ trên nút trống thì không có nút: không báo lỗi dù còn đích bấm, và đích bấm bị bỏ khi lưu.
    const noButton: LandingBlock[] = [{ type: 'audience', items: [{ label: 'Ông bà' }], ctaUrl: '/search' }, { type: 'hero', title: 'A', ctaLabel: ' ', ctaUrl: '/' }];
    expect(checkRequired(noButton)).toEqual([]);
    expect(dropEmptyButtons(noButton)).toEqual([{ type: 'audience', items: [{ label: 'Ông bà' }] }, { type: 'hero', title: 'A' }]);
    expect(dropEmptyButtons(blocks)).toEqual(blocks);
    // Bỏ kiểu banner cũ khi lưu: ảnh tràn không còn đòi ảnh.
    expect(blocksForSave([{ type: 'hero', title: 'A', layout: 'cover' }])).toEqual([{ type: 'hero', title: 'A' }]);
    // Danh mục không bắt buộc: không báo lỗi, thẻ chưa chọn bị bỏ khi lưu.
    const cats: LandingBlock[] = [{ type: 'categories', items: [{ categorySlug: '' }, { categorySlug: 'kho' }] }];
    expect(checkRequired(cats)).toEqual([]);
    expect(blocksForSave(cats)).toEqual([{ type: 'categories', items: [{ categorySlug: 'kho' }] }]);
    expect(checkRequired([{ type: 'products', categorySlug: 'kho-ca' }, ...BLOCK_TYPES.filter((t) => t === 'products').map(() => ({ type: 'products' as const, productSlugs: ['a'] }))])).toEqual([]);
  });

  it('khối vừa thêm (còn trống) đều bị báo thiếu trường bắt buộc, trừ Giới thiệu, Danh mục, Sản phẩm (để trống thì khách không thấy)', () => {
    for (const t of BLOCK_TYPES) {
      if (t === 'categories' || t === 'text' || t === 'products') expect(checkRequired([emptyBlock(t)]), t).toEqual([]);
      else expect(checkRequired([emptyBlock(t)]).length, t).toBeGreaterThan(0);
    }
  });
});

describe('nhân bản landing page', () => {
  it('giữ khối, thêm "(bản sao)", luôn là bản nháp, không mang theo đường dẫn', async () => {
    const { duplicateBody } = await import('./landing');
    const blocks = [{ type: 'cta' as const, title: 'Gọi', ctaLabel: 'Gọi', ctaUrl: 'tel:0868506166' }];
    const b = duplicateBody({ title: 'Quà Tết', theme: 'TET', seoDescription: null, coverImageUrl: '/a.png', blocks });
    expect(b).toEqual({ title: 'Quà Tết (bản sao)', theme: 'TET', seoDescription: '', coverImageUrl: '/a.png', blocks, isPublished: false });
    expect(duplicateBody({ title: 'x'.repeat(200), theme: 'DEFAULT', seoDescription: null, coverImageUrl: null, blocks: [] }).title).toHaveLength(200);
    // Bản sao giữ nền chìm.
    expect(duplicateBody({ title: 'a', theme: 'TET', seoDescription: null, coverImageUrl: null, backgroundImageUrl: '/bg.jpg', backgroundOpacity: 35, blocks: [] }))
      .toMatchObject({ backgroundImageUrl: '/bg.jpg', backgroundOpacity: 35 });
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
      categories: async () => [],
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
    expect(placeholderBlocks(tet.blocks)).toEqual([0, 1, 3, 4, 6, 7]);
    expect(placeholderBlocks([{ type: 'text', text: `${PLACEHOLDER_MARK} x` }, { type: 'text', text: 'Đã sửa' }])).toEqual([0]);
  });
});

describe('kéo thả khối', () => {
  it('đưa khối tới vị trí mới; chỉ số sai thì giữ nguyên', () => {
    expect(moveTo(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveTo(['a', 'b', 'c', 'd'], 3, 0)).toEqual(['d', 'a', 'b', 'c']);
    expect(moveTo(['a', 'b'], 0, 5)).toEqual(['a', 'b']);
  });
  it('thả nửa trên hay nửa dưới khối khác ra đúng vị trí', () => {
    expect(dropIndex(0, 2, false)).toBe(1); // a lên trên c: b, a, c
    expect(dropIndex(0, 2, true)).toBe(2); // a xuống dưới c: b, c, a
    expect(dropIndex(3, 0, false)).toBe(0);
    expect(dropIndex(3, 1, true)).toBe(2);
    expect(dropIndex(1, 1, true)).toBe(1); // thả lên chính nó: không đổi
  });
});

describe('khung 4 khối chính', () => {
  it('đưa banner, giới thiệu, danh mục, sản phẩm lên đầu (giữ nội dung đang có), thiếu thì thêm khối trống, còn lại giữ thứ tự', async () => {
    const { withCoreBlocks } = await import('./landing');
    const out = withCoreBlocks([
      { type: 'letter', text: 'Thư' },
      { type: 'products', productSlugs: ['a'] },
      { type: 'hero', title: 'A' },
      { type: 'text', text: 'Hai' },
      { type: 'text', text: 'Ba' },
    ]);
    expect(out).toEqual([
      { type: 'hero', title: 'A' },
      { type: 'text', text: 'Hai' },
      { type: 'products', productSlugs: ['a'] },
      { type: 'letter', text: 'Thư' },
      { type: 'text', text: 'Ba' },
    ]);
    expect(withCoreBlocks(out)).toEqual(out);
  });

  it('xem trước khối danh mục: gắn tên, ảnh danh mục; ảnh riêng được ưu tiên; danh mục không còn thì bỏ', async () => {
    const { resolveBlocks } = await import('./landing');
    const [b] = await resolveBlocks([{ type: 'categories', items: [{ categorySlug: 'kho' }, { categorySlug: 'mat' }, { categorySlug: 'banh', imageUrl: '/x.webp' }] }], {
      bySlug: async () => null, byCategory: async () => [],
      categories: async () => [{ id: '1', name: 'Khô', slug: 'kho', imageUrl: '/kho.webp' }, { id: '2', name: 'Bánh', slug: 'banh', imageUrl: null }],
    });
    expect(b).toEqual({ type: 'categories', items: [{ categorySlug: 'kho', name: 'Khô', imageUrl: '/kho.webp' }, { categorySlug: 'banh', name: 'Bánh', imageUrl: '/x.webp' }] });
  });
});

describe('bày trí trang khách', () => {
  it('Tặng ai + Quà doanh nghiệp liền nhau thành cặp; Cam kết + Kêu gọi thành dải cuối; còn lại đứng riêng', async () => {
    const { groupBlocks } = await import('./landing');
    const g = groupBlocks([
      { type: 'hero', title: 'A' },
      { type: 'business', items: [{ label: 'B' }] },
      { type: 'audience', items: [{ label: 'C' }] },
      { type: 'audience', items: [{ label: 'D' }] },
      { type: 'features', items: [{ title: 'E' }] },
      { type: 'cta', title: 'F', ctaLabel: 'G', ctaUrl: '/' },
      { type: 'features', items: [{ title: 'H' }] },
    ]);
    expect(g.map((x) => `${x.kind}@${x.index}`)).toEqual(['one@0', 'pair@1', 'one@3', 'band@4', 'one@6']);
    // Khối trống bị bỏ qua, khối sau đẩy lên (vẫn ghép cặp qua khối trống); vị trí gốc giữ nguyên.
    const g2 = groupBlocks([
      { type: 'audience', items: [{ label: 'A' }] },
      { type: 'text', text: ' ' },
      { type: 'products', products: [] },
      { type: 'business', items: [{ label: 'B' }] },
      { type: 'text', text: 'Có chữ' },
    ]);
    expect(g2).toMatchObject([{ kind: 'pair', index: 0, bIndex: 3 }, { kind: 'one', index: 4 }]);
  });
});

describe('nút thẻ lớn', () => {
  it('đích Zalo thì ghi Nhắn Zalo tư vấn, còn lại Xem ngay', async () => {
    const { cardButtonLabel } = await import('./landing');
    expect(cardButtonLabel('https://zalo.me/0868506166')).toBe('Nhắn Zalo tư vấn');
    expect(cardButtonLabel('/search?gia=duoi-100k')).toBe('Xem ngay');
    expect(cardButtonLabel(undefined)).toBe('Xem ngay');
    expect(cardButtonLabel('https://zalo.me/0868506166', ' Mua ngay ')).toBe('Mua ngay');
  });
});

describe('mở trang để sửa', () => {
  it('giữ thứ tự đã kéo, thiếu khối chính thì thêm khối trống lên đầu; khối chính là khối đầu của mỗi loại', async () => {
    const { ensureCoreBlocks, coreBlockIndexes } = await import('./landing');
    const out = ensureCoreBlocks([
      { type: 'links', items: [{ label: 'Set', linkUrl: '/' }] },
      { type: 'hero', title: 'A' },
      { type: 'products', productSlugs: ['a'] },
      { type: 'text', text: 'Gt' },
    ]);
    expect(out.map((b) => b.type)).toEqual(['links', 'hero', 'products', 'text']);
    expect(ensureCoreBlocks(out)).toEqual(out);
    expect([...coreBlockIndexes(out)].sort()).toEqual([1, 2, 3]);
    expect(ensureCoreBlocks([]).map((b) => b.type)).toEqual(['hero', 'text', 'products']);
  });
  it('nền chìm: không có ảnh thì không có nền, độ đậm ép về 5..60', async () => {
    const { toBackground, DEFAULT_BACKGROUND_OPACITY } = await import('./landing');
    expect(toBackground('', 20)).toBeNull();
    expect(toBackground(null, 20)).toBeNull();
    expect(toBackground(' /bg.jpg ', 35)).toEqual({ imageUrl: '/bg.jpg', opacity: 35 });
    expect(toBackground('/bg.jpg', 99)?.opacity).toBe(99);
    expect(toBackground('/bg.jpg', 150)?.opacity).toBe(100);
    expect(toBackground('/bg.jpg', 1)?.opacity).toBe(5);
    expect(toBackground('/bg.jpg', 'x')?.opacity).toBe(DEFAULT_BACKGROUND_OPACITY);
  });
  it('thẻ set quà dẫn sang Zalo và có ảnh thì mở cửa sổ chi tiết', async () => {
    const { opensDetail } = await import('./landing');
    expect(opensDetail({ linkUrl: 'https://zalo.me/0868506166', imageUrl: '/a.webp' })).toBe(true);
    expect(opensDetail({ linkUrl: 'https://zalo.me/0868506166' })).toBe(false);
    expect(opensDetail({ linkUrl: '/products', imageUrl: '/a.webp' })).toBe(false);
    expect(opensDetail({ linkUrl: '/products', imageUrl: '/a.webp', product: {} })).toBe(true);
  });
  it('neo khối theo tiêu đề (trùng thì thêm số), link #neo cuộn tới khối, nút trỏ tới khối không còn thì báo', async () => {
    const { blockAnchors, landingTarget, checkRequired } = await import('./landing');
    expect(blockAnchors([
      { type: 'hero', title: 'Quà Tết đậm vị' }, { type: 'links', title: 'Set quà', items: [] }, { type: 'countdown', endsAt: '', title: '' }, { type: 'links', title: 'Set quà', items: [] },
    ] as never)).toEqual(['qua-tet-dam-vi', 'set-qua', 'dem-nguoc', 'set-qua-2']);
    expect(landingTarget('#set-qua')).toEqual({ kind: 'anchor', id: 'set-qua' });
    expect(landingTarget('#Có Dấu').kind).toBe('none');
    const ok = checkRequired([{ type: 'hero', title: 'A', ctaLabel: 'Xem', ctaUrl: '#set-qua' }, { type: 'links', title: 'Set quà', items: [{ label: 'x', linkUrl: '/products' }] }] as never);
    expect(ok).toEqual([]);
    const bad = checkRequired([{ type: 'hero', title: 'A', ctaLabel: 'Xem', ctaUrl: '#khong-con' }] as never);
    expect(bad).toMatchObject([{ block: 0, path: 'ctaUrl' }]);
  });
});
