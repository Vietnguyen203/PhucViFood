import { describe, expect, it } from 'vitest';
import { buildNotices, countUnread, titleWithCount, type NoticeSources } from './notifications';

const src: NoticeSources = {
  orders: { total: 7, items: [{ id: 'o1', code: 'PV-261203-AB12', totalAmount: 500000, placedAt: '2026-12-03T08:00:00Z', shipping: { name: 'Lan' } }] },
  affiliates: { total: 2, items: [{ id: 'a1', fullName: 'Minh', phone: '+84912345678', createdAt: '2026-12-03T09:00:00Z' }] },
  payouts: { total: 1, items: [{ id: 'p1', amount: 150000, createdAt: '2026-12-03T07:00:00Z', affiliate: { fullName: 'Hùng' } }] },
};

describe('thông báo admin', () => {
  it('gộp ba nguồn, mới nhất trước, tổng là số việc đang chờ', () => {
    const r = buildNotices(src);
    expect(r.items.map((i) => i.key)).toEqual(['affiliate:a1', 'order:o1', 'payout:p1']);
    expect(r.items[1]).toMatchObject({ title: 'Đơn mới PV-261203-AB12', href: '/admin/orders/o1' });
    expect(r.items[1].detail).toContain('500.000');
    expect(r.total).toBe(10);
    expect(r.groups.map((g) => g.total)).toEqual([7, 2, 1]);
  });

  it('số mới tính từ lần mở chuông gần nhất', () => {
    const { items } = buildNotices(src);
    expect(countUnread(items, null)).toBe(3);
    expect(countUnread(items, '2026-12-03T07:30:00Z')).toBe(2);
    expect(countUnread(items, '2026-12-03T09:00:00Z')).toBe(0);
  });

  it('số trên tiêu đề tab', () => {
    expect(titleWithCount('Đơn hàng | Phúc Vị', 3)).toBe('(3) Đơn hàng | Phúc Vị');
    expect(titleWithCount('(3) Đơn hàng | Phúc Vị', 0)).toBe('Đơn hàng | Phúc Vị');
    expect(titleWithCount('(2) X', 150)).toBe('(99+) X');
  });
});
