import { describe, expect, it } from 'vitest';
import { chunk, channelBreakdown, channelName, commissionsByDay, commissionsByMonth, periodRange, periodText, fillTimeline, periodLabel, rangeToQuery, referralUrl } from './partner';

// 2026-03-16 05:00 giờ Việt Nam
const NOW = new Date('2026-03-15T22:00:00Z');

describe('hoa hồng theo ngày', () => {
  it('đủ ngày liên tiếp, ngày cuối là hôm nay theo giờ Việt Nam', () => {
    const d = commissionsByDay([], 7, NOW);
    expect(d).toHaveLength(7);
    expect(d[0].date).toBe('2026-03-10');
    expect(d[6].date).toBe('2026-03-16');
    expect(d.every((p) => p.orders === 0 && p.revenue === 0)).toBe(true);
  });
  it('cộng dồn theo ngày giờ Việt Nam (23h UTC đã là ngày hôm sau), bỏ khoản đã hủy', () => {
    const d = commissionsByDay([
      { createdAt: '2026-03-15T20:00:00Z', amount: 1000, status: 'ESTIMATED' }, // 03:00 ngày 16
      { createdAt: '2026-03-15T23:30:00Z', amount: 500, status: 'PAID' },        // 06:30 ngày 16
      { createdAt: '2026-03-15T23:30:00Z', amount: 9999, status: 'CANCELLED' },
      { createdAt: '2026-03-12T02:00:00Z', amount: 700, status: 'CONFIRMED' },   // ngày 12
    ], 7, NOW);
    expect(d.find((p) => p.date === '2026-03-16')).toMatchObject({ orders: 2, revenue: 1500 });
    expect(d.find((p) => p.date === '2026-03-12')).toMatchObject({ orders: 1, revenue: 700 });
  });
  it('bỏ khoản nằm ngoài khoảng', () => {
    const d = commissionsByDay([{ createdAt: '2026-01-01T00:00:00Z', amount: 5, status: 'PAID' }], 7, NOW);
    expect(d.reduce((n, p) => n + p.revenue, 0)).toBe(0);
  });
});

describe('hoạt động của link', () => {
  it('lấp đủ ngày theo giờ Việt Nam, giữ số liệu có sẵn', () => {
    const rows = [{ period: '2026-03-15', clicks: 2, visitors: 1, productViews: 3, addToCart: 1, checkoutStarts: 0 }];
    // 13/03 00:00 tới 16/03 00:00 giờ Việt Nam
    const t = fillTimeline(rows, { from: '2026-03-12T17:00:00Z', to: '2026-03-15T17:00:00Z' }, 'day');
    expect(t.map((p) => p.period)).toEqual(['2026-03-13', '2026-03-14', '2026-03-15']);
    expect(t[2].clicks).toBe(2);
    expect(t[0].clicks).toBe(0);
  });
  it('lấp đủ tháng qua năm mới', () => {
    const t = fillTimeline([], { from: '2025-11-20T00:00:00Z', to: '2026-02-03T00:00:00Z' }, 'month');
    expect(t.map((p) => p.period)).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
    expect(periodLabel('2026-01')).toBe('01/2026');
    expect(periodLabel('2026-01-05')).toBe('05/01/2026');
  });
  it('gộp theo kênh, kênh nhiều lượt bấm trước, kênh chỉ có tương tác vẫn hiện', () => {
    const rows = channelBreakdown({
      clicks: { total: 7, uniqueVisitors: 5, byChannel: [{ channelCode: 'zalo', clicks: 2, visitors: 2 }, { channelCode: 'facebook', clicks: 5, visitors: 3 }] },
      events: [{ channelCode: 'facebook', type: 'ADD_TO_CART', count: 2 }, { channelCode: null, type: 'PRODUCT_VIEW', count: 1 }],
    });
    expect(rows.map((r) => r.channelCode)).toEqual(['facebook', 'zalo', null]);
    expect(rows[0].addToCart).toBe(2);
    expect(channelName('facebook')).toBe('Facebook');
    expect(channelName('nhom-me-bim')).toBe('nhom-me-bim');
    expect(channelName(null)).toBe('Không rõ kênh');
  });
  it('khoảng tự chọn: gồm cả ngày cuối, báo lỗi khi ngược hoặc quá dài', () => {
    expect(rangeToQuery({ kind: 'custom', from: '2026-03-01', to: '2026-03-01' })).toEqual({ from: '2026-02-28T17:00:00.000Z', to: '2026-03-01T17:00:00.000Z' });
    expect(rangeToQuery({ kind: 'custom', from: '2026-03-02', to: '2026-03-01' })).toHaveProperty('error');
    expect(rangeToQuery({ kind: 'custom', from: '2025-01-01', to: '2026-03-01' })).toHaveProperty('error');
    expect(rangeToQuery({ kind: 'custom', from: '', to: '2026-03-01' })).toHaveProperty('error');
    expect(rangeToQuery({ kind: 'days', days: 7 }, NOW)).toEqual({ from: '2026-03-08T22:00:00.000Z', to: '2026-03-15T22:00:00.000Z' });
  });
});

describe('chia lô mã sản phẩm', () => {
  it('bỏ trùng, giữ thứ tự, mỗi lô không quá size', () => {
    expect(chunk(['a', 'b', 'a', 'c', 'd', 'e'], 2)).toEqual([['a', 'b'], ['c', 'd'], ['e']]);
    expect(chunk([], 100)).toEqual([]);
  });
});

describe('khoảng Ngày / Tháng / Năm ở Tổng quan CTV', () => {
  it('Ngày = hôm nay, Tháng = từ mùng 1, Năm = 12 tháng tính cả tháng này', () => {
    expect(periodRange('day', '2026-12-09')).toEqual({ from: '2026-12-09', to: '2026-12-09' });
    expect(periodRange('month', '2026-12-09')).toEqual({ from: '2026-12-01', to: '2026-12-09' });
    expect(periodRange('year', '2026-12-09')).toEqual({ from: '2026-01-01', to: '2026-12-09' });
    expect(periodRange('year', '2026-03-15')).toEqual({ from: '2025-04-01', to: '2026-03-15' });
  });

  it('mô tả khoảng', () => {
    expect(periodText('day', '2026-12-09')).toBe('Hôm nay, 09/12/2026');
    expect(periodText('month', '2026-12-09')).toBe('Tháng 12/2026');
    expect(periodText('year', '2026-03-15')).toBe('12 tháng: 04/2025 – 03/2026');
  });

  it('gom hoa hồng theo tháng, đủ 12 tháng, bỏ khoản đã hủy', () => {
    const d = commissionsByMonth([
      { createdAt: '2026-11-30T18:00:00Z', amount: 100, status: 'PAID' }, // 01/12 giờ VN
      { createdAt: '2026-05-10T03:00:00Z', amount: 50, status: 'CONFIRMED' },
      { createdAt: '2026-05-11T03:00:00Z', amount: 999, status: 'CANCELLED' },
    ], '2026-01-01', '2026-12-09');
    expect(d).toHaveLength(12);
    expect(d[0].date).toBe('2026-01');
    expect(d.find((p) => p.date === '2026-12')).toMatchObject({ orders: 1, revenue: 100 });
    expect(d.find((p) => p.date === '2026-05')).toMatchObject({ orders: 1, revenue: 50 });
  });
});

describe('link giới thiệu theo sản phẩm', () => {
  it('trang chủ và trang sản phẩm, trang đón link đọc lại được đích', async () => {
    const { landingTarget } = await import('./referral');
    expect(referralUrl('https://phucvi.vn/', 'viet8430')).toBe('https://phucvi.vn/r/viet8430');
    const url = new URL(referralUrl('https://phucvi.vn', 'viet8430', 'mien-thao-duoc-500g'));
    expect(url.href).toBe('https://phucvi.vn/r/viet8430?to=/products/mien-thao-duoc-500g');
    expect(url.pathname).toBe('/r/viet8430');
    expect(landingTarget(url.searchParams.get('to'))).toBe('/products/mien-thao-duoc-500g');
  });
});
