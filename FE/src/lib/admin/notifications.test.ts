import { describe, expect, it } from 'vitest';
import { buildNotices, buildPartnerNotices, buildCustomerNotices, buildTeamNotices, countUnread, titleWithCount, type NoticeSources } from './notifications';

const src: NoticeSources = {
  orders: { total: 7, items: [{ id: 'o1', code: 'PV-261203-AB12', totalAmount: 500000, placedAt: '2026-12-03T08:00:00Z', shipping: { name: 'Lan' } }] },
  affiliates: { total: 2, items: [{ id: 'a1', fullName: 'Minh', phone: '+84912345678', createdAt: '2026-12-03T09:00:00Z' }] },
  payouts: { total: 1, items: [{ id: 'p1', amount: 150000, createdAt: '2026-12-03T07:00:00Z', affiliate: { fullName: 'Hùng' } }] },
  consultations: { total: 0, items: [] },
  care: { total: 0, items: [] },
};

describe('thông báo admin', () => {
  it('gộp ba nguồn, mới nhất trước, tổng là số việc đang chờ', () => {
    const r = buildNotices(src);
    expect(r.items.map((i) => i.key)).toEqual(['affiliate:a1', 'order:o1', 'payout:p1']);
    expect(r.items[1]).toMatchObject({ title: 'Đơn mới PV-261203-AB12', href: '/admin/orders/o1' });
    expect(r.items[1].detail).toContain('500.000');
    expect(r.total).toBe(10);
    expect(r.groups.map((g) => g.total)).toEqual([7, 2, 1, 0, 0]);
  });

  it('có yêu cầu tư vấn chờ gọi và đơn chờ CSKH liên hệ, cộng vào tổng việc chờ', () => {
    const r = buildNotices({
      ...src,
      consultations: { total: 4, items: [{ id: 'c1', phone: '+84912345678', note: null, createdAt: '2026-12-03T10:00:00Z' }] },
      care: { total: 3, items: [{ id: 'o9', code: 'PV-9', shipName: 'Hoa', daysWaiting: 5, deliveredAt: '2026-11-28T00:00:00Z' }] },
    });
    expect(r.total).toBe(17);
    expect(r.groups.slice(3)).toEqual([
      { kind: 'consultation', label: 'Tư vấn chờ gọi', total: 4, href: '/admin/consultations' },
      { kind: 'care', label: 'Đơn chờ CSKH liên hệ', total: 3, href: '/admin/care-queue' },
    ]);
    expect(r.items[0]).toMatchObject({ key: 'consultation:c1', title: 'Khách cần tư vấn: 0912 345 678', detail: 'Chờ gọi lại', href: '/admin/consultations' });
    expect(r.items.at(-1)).toMatchObject({ key: 'care:o9', title: 'Chờ CSKH liên hệ: đơn PV-9', detail: 'Hoa · đã giao 5 ngày', href: '/admin/orders/o9' });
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

describe('thông báo CTV', () => {
  it('mỗi hoa hồng sinh sự kiện theo mốc thời gian của nó, đơn mới không lộ số tiền', () => {
    const r = buildPartnerNotices({
      commissions: [
        { id: 'c1', orderCode: 'PV-1', amount: 20000, createdAt: '2026-12-01T00:00:00Z', confirmedAt: '2026-12-03T00:00:00Z', cancelledAt: null, cancelReason: null },
        { id: 'c2', orderCode: 'PV-2', amount: 30000, createdAt: '2026-12-02T00:00:00Z', confirmedAt: null, cancelledAt: '2026-12-02T05:00:00Z', cancelReason: null },
      ],
      payouts: [{ id: 'p1', totalAmount: 120000, createdAt: '2026-12-04T00:00:00Z' }],
      requests: [
        { id: 'r1', amount: 120000, status: 'APPROVED', handledAt: '2026-12-03T12:00:00Z', rejectReason: null },
        { id: 'r2', amount: 50000, status: 'PENDING', handledAt: null, rejectReason: null },
        { id: 'r3', amount: 50000, status: 'REJECTED', handledAt: '2026-11-30T00:00:00Z', rejectReason: 'Sai số tài khoản' },
      ],
    });
    expect(r.items.map((i) => i.key)).toEqual(['paid:p1', 'approved:r1', 'confirmed:c1', 'cancelled:c2', 'order:c2', 'order:c1', 'rejected:r3']);
    expect(r.items.find((i) => i.key === 'order:c1')!.detail).not.toContain('20.000');
    expect(r.items.find((i) => i.key === 'rejected:r3')!.detail).toBe('Sai số tài khoản');
    expect(r.groups).toBeUndefined();
  });
});

describe('thông báo khách', () => {
  it('đơn đổi trạng thái và đã nhận tiền, không báo lúc đặt hay hoàn tất', () => {
    const r = buildCustomerNotices([
      { code: 'PV-1', totalAmount: 270000, paidAt: '2026-12-02T01:00:00Z', history: [
        { status: 'PLACED', at: '2026-12-02T00:00:00Z' }, { status: 'CONFIRMED', at: '2026-12-02T02:00:00Z' }, { status: 'SHIPPING', at: '2026-12-03T00:00:00Z' },
      ] },
      { code: 'PV-2', totalAmount: 100000, paidAt: null, history: [{ status: 'DELIVERED', at: '2026-12-01T00:00:00Z' }, { status: 'COMPLETED', at: '2026-12-04T00:00:00Z' }] },
    ]);
    expect(r.items.map((i) => i.key)).toEqual(['SHIPPING:PV-1', 'CONFIRMED:PV-1', 'paid:PV-1', 'DELIVERED:PV-2']);
    expect(r.items[2].detail).toContain('270.000');
    expect(r.items[0].href).toBe('/account?order=PV-1');
  });
});

describe('thông báo của Team Kinh Doanh', () => {
  const order = {
    id: 'o1', code: 'PV-261211-AB12', customer: 'Nguyễn Văn An', totalAmount: 250_000,
    history: [
      { fromStatus: null, toStatus: 'PLACED', actorType: 'CUSTOMER', at: '2026-12-11T08:00:00Z' },
      { fromStatus: 'PLACED', toStatus: 'CONFIRMED', actorType: 'TEAM', at: '2026-12-11T08:05:00Z' },
      { fromStatus: 'CONFIRMED', toStatus: 'CONFIRMED', actorType: 'ADMIN', at: '2026-12-11T08:06:00Z' },
      { fromStatus: 'CONFIRMED', toStatus: 'SHIPPING', actorType: 'ADMIN', at: '2026-12-11T09:00:00Z' },
    ],
  };
  it('báo đơn mới cần xác nhận và đơn được Phúc Vị đổi trạng thái, mới nhất trước; bỏ thao tác của chính team và dòng thanh toán', () => {
    const { items } = buildTeamNotices([order]);
    expect(items.map((n) => [n.title, n.detail])).toEqual([
      ['Đơn PV-261211-AB12 đang giao', 'Phúc Vị · Nguyễn Văn An'],
      ['Đơn mới PV-261211-AB12 cần xác nhận', 'Nguyễn Văn An · 250.000₫'],
    ]);
    expect(items[0].href).toBe('/affiliate/account/orders?open=o1');
  });
  it('đơn hủy dùng kiểu thông báo hủy', () => {
    const { items } = buildTeamNotices([{ ...order, history: [{ fromStatus: 'PLACED', toStatus: 'CANCELLED', actorType: 'SYSTEM', at: '2026-12-11T10:00:00Z' }] }]);
    expect(items[0]).toMatchObject({ kind: 'cancelled', title: 'Đơn PV-261211-AB12 đã hủy', detail: 'Hệ thống · Nguyễn Văn An' });
  });
});
