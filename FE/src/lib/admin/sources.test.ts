import { describe, expect, it } from 'vitest';
import { channelSlices, mergeSources, sourceChannelLabel, sourceTotals, teamBars } from './sources';

const act = (affiliateId: string, channelCode: string | null, clicks: number) => ({ affiliateId, channelCode, clicks, visitors: clicks, productViews: 1, addToCart: 0, checkoutStarts: 0 });

describe('báo cáo nguồn đơn hàng', () => {
  it('gộp hoạt động với đơn theo CTV + kênh; CTV doanh thu cao trước, khách tự vào ở cuối', () => {
    const rows = mergeSources(
      [act('a', 'facebook', 10), act('b', 'tiktok', 50), act('a', null, 2)],
      [
        { affiliateId: 'a', channelCode: 'facebook', orders: 2, viaCode: 0, revenue: 700000 },
        { affiliateId: null, channelCode: null, orders: 3, viaCode: 0, revenue: 900000 },
        { affiliateId: 'b', channelCode: null, orders: 1, viaCode: 1, revenue: 100000 },
      ],
    );
    expect(rows.map((r) => [r.affiliateId, r.channelCode])).toEqual([['a', 'facebook'], ['a', null], ['b', null], ['b', 'tiktok'], [null, null]]);
    expect(rows[0]).toMatchObject({ clicks: 10, orders: 2, revenue: 700000 });
    expect(rows[2]).toMatchObject({ clicks: 0, orders: 1, viaCode: 1 });
    expect(sourceTotals(rows)).toMatchObject({ clicks: 62, orders: 6, revenue: 1700000 });
  });

  it('nhãn kênh: tên mạng xã hội, link chung, hoặc không có với khách tự vào', () => {
    expect(sourceChannelLabel({ affiliateId: 'a', channelCode: 'facebook' })).toBe('Facebook');
    expect(sourceChannelLabel({ affiliateId: 'a', channelCode: null })).toBe('Link chung (không gắn kênh)');
    expect(sourceChannelLabel({ affiliateId: null, channelCode: null })).toBe('—');
  });
});

describe('biểu đồ nguồn', () => {
  const rows = mergeSources(
    [act('a', 'facebook', 10), act('a', 'tiktok', 30), act('b', 'facebook', 5)],
    [
      { affiliateId: 'a', channelCode: 'facebook', orders: 2, viaCode: 0, revenue: 500 },
      { affiliateId: 'a', channelCode: 'tiktok', orders: 1, viaCode: 0, revenue: 100 },
      { affiliateId: 'b', channelCode: 'facebook', orders: 1, viaCode: 0, revenue: 300 },
      { affiliateId: null, channelCode: null, orders: 4, viaCode: 0, revenue: 200 },
    ],
  );

  it('gộp theo kênh của mọi team; lượt bấm bỏ nhóm khách tự vào', () => {
    expect(channelSlices(rows, 'revenue').map((s) => [s.key, s.value])).toEqual([['facebook', 800], ['direct', 200], ['tiktok', 100]]);
    expect(channelSlices(rows, 'clicks').map((s) => [s.key, s.value])).toEqual([['tiktok', 30], ['facebook', 15]]);
    expect(channelSlices(rows, 'orders')[0]).toMatchObject({ key: 'direct', name: 'Khách tự vào web', value: 4 });
  });

  it('mỗi team một thanh chia theo kênh, cùng thứ tự kênh với biểu đồ tròn', () => {
    const order = channelSlices(rows, 'clicks').map((s) => s.key);
    const bars = teamBars(rows, 'clicks', order);
    expect(bars.map((b) => [b.affiliateId, b.total])).toEqual([['a', 40], ['b', 5]]);
    expect(bars[0].segments.map((s) => s.key)).toEqual(['tiktok', 'facebook']);
    expect(teamBars(rows, 'revenue', []).find((b) => b.affiliateId === 'a')?.total).toBe(600);
  });
});
