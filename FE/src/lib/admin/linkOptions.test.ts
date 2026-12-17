import { describe, expect, it } from 'vitest';
import { buildLinkOptions, describeLink, filterLinkOptions, foldText, STATIC_LINKS } from './linkOptions';

const options = buildLinkOptions({
  categories: [{ name: 'Fast Food', slug: 'fast-food' }],
  products: [{ name: 'Bò xuyên tiêu', slug: 'bo-xuyen-tieu' }],
  articles: [{ title: 'Món ngon ngày Tết', slug: 'mon-ngon-ngay-tet' }],
  landings: [{ title: 'Quà Tết', slug: 'qua-tet', isPublished: false }, { title: 'Quà Noel', slug: 'qua-noel', isPublished: true }],
});

describe('đích bấm có sẵn', () => {
  it('ghép trang cố định với danh mục, sản phẩm, bài viết, landing; landing chưa bật ghi (nháp)', () => {
    expect(options.length).toBe(STATIC_LINKS.length + 5);
    expect(options).toContainEqual({ value: '/categories/fast-food', label: 'Fast Food', group: 'Danh mục' });
    expect(options).toContainEqual({ value: '/products/bo-xuyen-tieu', label: 'Bò xuyên tiêu', group: 'Sản phẩm' });
    expect(options).toContainEqual({ value: '/news/mon-ngon-ngay-tet', label: 'Món ngon ngày Tết', group: 'Tin tức' });
    expect(options).toContainEqual({ value: '/landing/qua-tet', label: 'Quà Tết (nháp)', group: 'Landing page' });
    expect(options).toContainEqual({ value: '/landing/qua-noel', label: 'Quà Noel', group: 'Landing page' });
    expect(options).toContainEqual({ value: '/search?gia=100-200', label: '100.000₫ - 200.000₫', group: 'Chọn theo giá' });
  });

  it('lọc không dấu theo tên hoặc đường dẫn, mọi từ đều phải khớp', () => {
    expect(foldText(' Quà Đặc Sản ')).toBe('qua dac san');
    expect(filterLinkOptions(options, 'qua tet').map((o) => o.value)).toEqual(['/landing/qua-tet']);
    expect(filterLinkOptions(options, 'bo xuyen').map((o) => o.value)).toEqual(['/products/bo-xuyen-tieu']);
    expect(filterLinkOptions(options, '/categories').map((o) => o.value)).toEqual(['/categories/fast-food']);
  });

  it('ô trống hoặc đang là một đích có sẵn thì hiện tất cả, theo thứ tự nhóm', () => {
    expect(filterLinkOptions(options, '')).toHaveLength(options.length);
    const all = filterLinkOptions(options, '/search');
    expect(all).toHaveLength(options.length);
    expect(all[0].group).toBe('Trang');
    expect(all[all.length - 1].group).toBe('Liên hệ');
  });

  it('mô tả đích đang nhập', () => {
    expect(describeLink('/categories/fast-food', options)).toBe('Danh mục: Fast Food');
    expect(describeLink('https://zalo.me/0972658293', options)).toBe('Link ngoài, mở tab mới');
    expect(describeLink('tel:0912345678', options)).toBe('Gọi điện');
    expect(describeLink('/abc', options)).toBe('Trang trong cửa hàng (không có trong danh sách)');
    expect(describeLink('  ', options)).toBeNull();
  });
});
