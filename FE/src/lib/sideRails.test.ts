import { describe, expect, it } from 'vitest';
import { DEFAULT_SIDE_RAILS, railTarget, resolveSideRails, type SideRail } from './sideRails';

const rail: SideRail = { isVisible: false, title: 'A', body: null, imageUrl: null, ctaLabel: null, ctaUrl: null, links: [] };

describe('resolveSideRails', () => {
  it('chưa cấu hình thì dùng mặc định (trái Chăm sóc khách hàng, phải Đăng ký CTV)', () => {
    expect(resolveSideRails({ configured: false })).toBe(DEFAULT_SIDE_RAILS);
    expect(DEFAULT_SIDE_RAILS.left.title).toBe('Chăm sóc khách hàng');
    expect(DEFAULT_SIDE_RAILS.right.ctaUrl).toBe('/affiliate');
  });
  it('đã lưu thì dùng đúng nội dung admin, kể cả dải đang tắt', () => {
    expect(resolveSideRails({ configured: true, left: rail, right: { ...rail, isVisible: true } })).toEqual({ left: rail, right: { ...rail, isVisible: true } });
  });
});

describe('railTarget', () => {
  it('phân loại trang trong cửa hàng, link ngoài, gọi điện', () => {
    expect(railTarget('/orders')).toEqual({ kind: 'internal', to: '/orders' });
    expect(railTarget('https://zalo.me/123')).toEqual({ kind: 'external', href: 'https://zalo.me/123' });
    expect(railTarget('tel:0972658293')).toEqual({ kind: 'tel', href: 'tel:0972658293' });
  });
  it('giá trị lạ hoặc nguy hiểm thì không bấm được', () => {
    for (const v of ['javascript:alert(1)', '//evil.com', 'tel:abc', '', null]) expect(railTarget(v)).toEqual({ kind: 'none' });
  });
});
