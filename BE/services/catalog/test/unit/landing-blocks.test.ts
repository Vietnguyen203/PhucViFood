import { describe, expect, it } from 'vitest';
import { isIsoDateTimeWithZone, MAX_BLOCKS, parseLandingBlocks } from '../../src/landing-pages/blocks';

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
  it('nhận các loại khối cơ bản, cắt khoảng trắng, bỏ trường rỗng và trường lạ', () => {
    const blocks = ok([
      { type: 'hero', title: '  Quà Tết  ', eyebrow: '', ctaLabel: 'Xem quà', ctaUrl: '/search', hacker: '<script>' },
      { type: 'text', text: 'Câu chuyện', imageUrl: '/api/public/uploads/0193a2b4-0000-7000-8000-000000000000.webp', imageSide: 'left' },
      { type: 'products', productSlugs: ['Kho-Ca-Loc', 'kho-ca-loc', 'mien-ga'], limit: 4 },
      { type: 'links', items: [{ label: 'Dưới 100.000₫', linkUrl: '/search?gia=duoi-100' }] },
      { type: 'features', items: [{ title: 'Giao toàn quốc' }] },
      { type: 'testimonials', items: [{ name: 'Chị Lan', text: 'Ngon' }] },
      { type: 'cta', title: 'Đặt quà doanh nghiệp', ctaLabel: 'Gọi ngay', ctaUrl: 'tel:0868506166' },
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

  it('từ chối loại lạ, link nguy hiểm, nút thiếu nửa; khối sản phẩm trống thì nhận', () => {
    expect(errs([{ type: 'video' }])).toHaveLength(1);
    expect(errs([{ type: 'cta', title: 'x', ctaLabel: 'x', ctaUrl: '//evil.com' }])).toHaveLength(1);
    expect(errs([{ type: 'hero', title: 'x', imageUrl: 'javascript:1' }])).toHaveLength(1);
    expect(errs([{ type: 'hero', title: 'x', ctaLabel: 'Mua' }])).toHaveLength(1);
    expect(errs([{ type: 'products' }])).toHaveLength(0);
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

describe('khối thư ngỏ, tặng ai và đầu trang ảnh tràn', () => {
  const img = '/api/public/uploads/0193a2b4-0000-7000-8000-000000000000.webp';
  it('thư ngỏ: chỉ bắt buộc nội dung, giữ lời chào và chữ ký', () => {
    expect(ok([{ type: 'letter', greeting: ' Kính gửi Quý khách, ', text: 'Nội dung', signature: 'Phúc Vị Foods' }])).toEqual([
      { type: 'letter', greeting: 'Kính gửi Quý khách,', text: 'Nội dung', signature: 'Phúc Vị Foods' },
    ]);
    expect(errs([{ type: 'letter', text: '' }])).toEqual(['blocks[0].text: bắt buộc']);
  });
  it('tặng ai: 1-8 người nhận, nút cần đủ hai trường', () => {
    expect(ok([{ type: 'audience', title: 'Tặng ai', items: [{ label: 'Ông bà, bố mẹ' }], imageUrl: img, ctaLabel: 'Xem quà', ctaUrl: '/search' }])[0])
      .toMatchObject({ type: 'audience', items: [{ label: 'Ông bà, bố mẹ' }], imageUrl: img });
    expect(errs([{ type: 'audience', items: [] }])).toEqual(['blocks[0].items: cần từ 1 đến 8 mục']);
    expect(errs([{ type: 'audience', items: [{ label: 'A' }], ctaLabel: 'Xem' }])).toEqual(['blocks[0]: nút cần đủ cả chữ trên nút và đích bấm']);
  });
  it('đầu trang ảnh tràn: cần ảnh; split là mặc định nên không lưu', () => {
    expect(ok([{ type: 'hero', title: 'A', imageUrl: img, layout: 'cover' }])[0]).toMatchObject({ layout: 'cover' });
    expect(ok([{ type: 'hero', title: 'A', layout: 'split' }])[0]).not.toHaveProperty('layout');
    expect(errs([{ type: 'hero', title: 'A', layout: 'cover' }])).toEqual(['blocks[0]: kiểu ảnh tràn cần có ảnh']);
    expect(errs([{ type: 'hero', title: 'A', layout: 'full' }])).toEqual(['blocks[0].layout: chỉ nhận split, cover hoặc panel']);
    expect(ok([{ type: 'hero', title: 'A', layout: 'panel' }])[0]).toMatchObject({ layout: 'panel' });
  });

  it('đầu trang có dòng ghi chú dưới nút; tối đa 100 ký tự', () => {
    expect(ok([{ type: 'hero', title: 'A', note: '  Bộ quà từ 150.000₫ ' }])[0]).toMatchObject({ note: 'Bộ quà từ 150.000₫' });
    expect(errs([{ type: 'hero', title: 'A', note: 'x'.repeat(101) }])).toHaveLength(1);
  });

  it('ô dẫn đường kiểu thẻ: nhận cards và nhãn góc; list là mặc định nên không lưu', () => {
    const [cards] = ok([{ type: 'links', layout: 'cards', items: [{ label: 'Set 150k', linkUrl: '/search?gia=duoi-200', imageUrl: img, badge: ' Bán chạy ' }] }]);
    expect(cards).toMatchObject({ layout: 'cards', items: [{ badge: 'Bán chạy', imageUrl: img }] });
    expect(ok([{ type: 'links', layout: 'list', items: [{ label: 'A', linkUrl: '/' }] }])[0]).not.toHaveProperty('layout');
    expect(errs([{ type: 'links', layout: 'grid', items: [{ label: 'A', linkUrl: '/' }] }])).toEqual(['blocks[0].layout: chỉ nhận list hoặc cards']);
    expect(errs([{ type: 'links', items: [{ label: 'A', linkUrl: '/', badge: 'x'.repeat(25) }] }])).toHaveLength(1);
  });

  it('thẻ set quà gắn sản phẩm bán bằng productSlug (chữ thường); slug sai thì báo lỗi', () => {
    expect(ok([{ type: 'links', layout: 'cards', items: [{ label: 'Set A', linkUrl: '/', productSlug: 'Set-Van-Bao' }] }])[0]).toMatchObject({ items: [{ productSlug: 'set-van-bao' }] });
    expect(errs([{ type: 'links', items: [{ label: 'A', linkUrl: '/', productSlug: 'có dấu cách' }] }])).toEqual(['blocks[0].items[0].productSlug: slug sản phẩm không hợp lệ']);
  });

  it('giá set quà trên thẻ: số nguyên VND từ 1.000₫, giá trước giảm không thấp hơn giá bán', () => {
    expect(ok([{ type: 'links', items: [{ label: 'A', linkUrl: '/', price: 1300000, originalPrice: 1500000 }] }])[0]).toMatchObject({ items: [{ price: 1300000, originalPrice: 1500000 }] });
    expect(errs([{ type: 'links', items: [{ label: 'A', linkUrl: '/', price: 1.5 }] }])).toEqual(['blocks[0].items[0].price: số tiền VND từ 1.000₫']);
    expect(errs([{ type: 'links', items: [{ label: 'A', linkUrl: '/', price: 200000, originalPrice: 100000 }] }])).toEqual(['blocks[0].items[0].originalPrice: giá trước giảm phải từ giá bán trở lên']);
  });

  it('khối danh mục: tối đa 8 danh mục theo slug, không trùng; mô tả và ảnh riêng không bắt buộc', () => {
    const [b] = ok([{ type: 'categories', title: 'Chọn theo dòng sản phẩm', items: [{ categorySlug: ' Kho-Ca ' }, { categorySlug: 'banh', text: 'Giòn rụm', imageUrl: img }] }]);
    expect(b).toEqual({ type: 'categories', title: 'Chọn theo dòng sản phẩm', items: [{ categorySlug: 'kho-ca' }, { categorySlug: 'banh', text: 'Giòn rụm', imageUrl: img }] });
    expect(errs([{ type: 'categories', items: Array.from({ length: 9 }, (_, i) => ({ categorySlug: `c${i}` })) }])).toEqual(['blocks[0].items: cần từ 0 đến 8 mục']);
    expect(errs([{ type: 'categories', items: [{ categorySlug: 'a' }, { categorySlug: 'A' }] }])).toEqual(['blocks[0].items[1].categorySlug: danh mục bị chọn trùng']);
    expect(errs([{ type: 'categories', items: [{ categorySlug: 'a b' }] }])).toEqual(['blocks[0].items[0].categorySlug: slug danh mục không hợp lệ']);
  });

  it('giới thiệu và sản phẩm để trống vẫn lưu được (trang khách bỏ qua khối trống)', () => {
    expect(ok([{ type: 'text', title: 'Giới thiệu' }])[0]).toEqual({ type: 'text', title: 'Giới thiệu', text: '' });
    expect(ok([{ type: 'products', productSlugs: [] }])[0]).toEqual({ type: 'products' });
  });

  it('khối danh mục để trống được (không có thẻ nào)', () => {
    expect(ok([{ type: 'categories', title: 'Danh mục', items: [] }])[0]).toEqual({ type: 'categories', title: 'Danh mục', items: [] });
  });

  it('thẻ lớn: chữ nút từng thẻ và ô Xem thêm cuối hàng không bắt buộc', () => {
    const [b] = ok([{ type: 'links', layout: 'cards', items: [{ label: 'Set 1', linkUrl: 'https://zalo.me/0868506166', ctaLabel: 'Mua ngay' }], moreLabel: 'Xem thêm các set quà khác', moreUrl: '/search' }]);
    expect(b).toEqual({ type: 'links', layout: 'cards', items: [{ label: 'Set 1', linkUrl: 'https://zalo.me/0868506166', ctaLabel: 'Mua ngay' }], moreLabel: 'Xem thêm các set quà khác', moreUrl: '/search' });
    expect(errs([{ type: 'links', items: [{ label: 'A', linkUrl: '/' }], moreUrl: 'javascript:alert(1)' }])[0]).toMatch(/^blocks\[0\]\.moreUrl: /);
  });

  it('quà doanh nghiệp: cùng khuôn với tặng ai (1-8 điểm mạnh, nút đủ cặp)', () => {
    expect(ok([{ type: 'business', title: 'Quà doanh nghiệp', items: [{ label: 'Tư vấn theo ngân sách' }], ctaLabel: 'Gọi', ctaUrl: 'tel:0868506166' }])[0])
      .toEqual({ type: 'business', title: 'Quà doanh nghiệp', items: [{ label: 'Tư vấn theo ngân sách' }], ctaLabel: 'Gọi', ctaUrl: 'tel:0868506166' });
    expect(errs([{ type: 'business', items: [{ label: 'A' }], ctaLabel: 'Gọi' }])).toEqual(['blocks[0]: nút cần đủ cả chữ trên nút và đích bấm']);
  });

  it('cảm nhận: số sao 1-5 và món đã mua không bắt buộc', () => {
    const [b] = ok([{ type: 'testimonials', items: [{ name: 'Chị Lan', text: 'Ngon', rating: 5, product: ' Set quà Tết ' }, { name: 'Anh Nam', text: 'Ổn' }] }]);
    expect(b).toEqual({ type: 'testimonials', items: [{ name: 'Chị Lan', text: 'Ngon', rating: 5, product: 'Set quà Tết' }, { name: 'Anh Nam', text: 'Ổn' }] });
    expect(errs([{ type: 'testimonials', items: [{ name: 'A', text: 'B', rating: 6 }] }])).toEqual(['blocks[0].items[0].rating: từ 1 đến 5 sao']);
    expect(errs([{ type: 'testimonials', items: [{ name: 'A', text: 'B', rating: 4.5 }] }])).toEqual(['blocks[0].items[0].rating: từ 1 đến 5 sao']);
  });

  it('khối đếm ngược: cần tiêu đề và ngày giờ có múi giờ, nút đủ cặp', () => {
    const [b] = ok([{ type: 'countdown', title: ' Còn bao lâu nữa là Tết ', endsAt: '2027-02-06T00:00:00+07:00', endedText: 'Chúc mừng năm mới!', extra: 1 }]);
    expect(b).toEqual({ type: 'countdown', title: 'Còn bao lâu nữa là Tết', endsAt: '2027-02-06T00:00:00+07:00', endedText: 'Chúc mừng năm mới!' });
    expect(errs([{ type: 'countdown', title: 'A' }])).toContain('blocks[0].endsAt: bắt buộc');
    expect(errs([{ type: 'countdown', title: 'A', endsAt: '2027-02-06' }]).some((m) => m.startsWith('blocks[0].endsAt'))).toBe(true);
    expect(errs([{ type: 'countdown', title: 'A', endsAt: '2027-02-06T00:00:00+07:00', ctaLabel: 'Đặt quà' }])).toContain('blocks[0]: nút cần đủ cả chữ trên nút và đích bấm');
  });

  it('ngày giờ ISO có múi giờ: chỉ nhận ngày có thật', () => {
    expect(isIsoDateTimeWithZone('2027-02-06T00:00:00+07:00')).toBe(true);
    expect(isIsoDateTimeWithZone('2027-02-06T17:30Z')).toBe(true);
    expect(isIsoDateTimeWithZone('2027-02-29T00:00:00+07:00')).toBe(false);
    expect(isIsoDateTimeWithZone('2027-02-06T24:00:00+07:00')).toBe(false);
    expect(isIsoDateTimeWithZone('2027-02-06T00:00:00')).toBe(false);
    expect(isIsoDateTimeWithZone('2027-02-06T00:00:00+15:00')).toBe(false);
  });
  it('nút dẫn tới khối trên trang (#neo) được nhận, neo sai dạng thì báo', () => {
    expect(errs([{ type: 'cta', title: 'Gọi', ctaLabel: 'Xem', ctaUrl: '#set-qua' }])).toHaveLength(0);
    expect(errs([{ type: 'cta', title: 'Gọi', ctaLabel: 'Xem', ctaUrl: '#Có Dấu' }]).length).toBeGreaterThan(0);
  });
});
