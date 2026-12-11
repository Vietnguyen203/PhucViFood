import { describe, expect, it } from 'vitest';
import { channelSlices, groupSources, mergeSources, rankSources, rankValue, sourceChannelLabel, sourceChildren, sourceTotals, teamBars, type SourceActivity } from './sources';

const act = (affiliateId: string | null, channelCode: string | null, clicks: number, source: string | null = null): SourceActivity =>
  ({ affiliateId, channelCode, source, visits: clicks, clicks: affiliateId ? clicks : 0, visitors: clicks, productViews: 1, addToCart: 0, checkoutStarts: 0 });

describe('báo cáo nguồn đơn hàng', () => {
  it('gộp hoạt động với đơn; CTV doanh thu cao trước; khách tự vào tách theo nguồn, ở cuối', () => {
    const rows = mergeSources(
      [act('a', 'facebook', 10), act('b', 'tiktok', 50), act('a', null, 2), act(null, null, 40, 'google'), act(null, null, 8, 'direct')],
      [
        { affiliateId: 'a', channelCode: 'facebook', source: null, orders: 2, viaCode: 0, revenue: 700000 },
        { affiliateId: null, channelCode: null, source: 'google', orders: 3, viaCode: 0, revenue: 900000 },
        { affiliateId: null, channelCode: null, source: null, orders: 1, viaCode: 0, revenue: 50000 },
        { affiliateId: 'b', channelCode: null, source: null, orders: 1, viaCode: 1, revenue: 100000 },
      ],
    );
    expect(rows.map((r) => [r.affiliateId, r.channelCode, r.source])).toEqual([
      ['a', 'facebook', null], ['a', null, null], ['b', null, null], ['b', 'tiktok', null],
      [null, null, 'google'], [null, null, 'unknown'], [null, null, 'direct'],
    ]);
    expect(rows[4]).toMatchObject({ visits: 40, orders: 3, revenue: 900000 });
    expect(sourceTotals(rows)).toMatchObject({ clicks: 62, visits: 110, orders: 7, revenue: 1750000 });
  });

  it('nhãn: kênh của link CTV, link chung, hoặc nguồn của khách tự vào', () => {
    expect(sourceChannelLabel({ affiliateId: 'a', channelCode: 'facebook' })).toBe('Facebook');
    expect(sourceChannelLabel({ affiliateId: 'a', channelCode: null })).toBe('Link chung (không gắn kênh)');
    expect(sourceChannelLabel({ affiliateId: null, channelCode: null, source: 'google' })).toBe('Google');
    expect(sourceChannelLabel({ affiliateId: null, channelCode: null, source: 'direct' })).toBe('Gõ thẳng / không rõ');
    expect(sourceChannelLabel({ affiliateId: null, channelCode: null, source: 'unknown' })).toBe('Chưa ghi nguồn (đơn cũ)');
  });
});

describe('biểu đồ nguồn', () => {
  const rows = mergeSources(
    [act('a', 'facebook', 10), act('a', 'tiktok', 30), act('b', 'facebook', 5), act(null, null, 20, 'facebook')],
    [
      { affiliateId: 'a', channelCode: 'facebook', source: null, orders: 2, viaCode: 0, revenue: 500 },
      { affiliateId: 'a', channelCode: 'tiktok', source: null, orders: 1, viaCode: 0, revenue: 100 },
      { affiliateId: 'b', channelCode: 'facebook', source: null, orders: 1, viaCode: 0, revenue: 300 },
      { affiliateId: null, channelCode: null, source: 'direct', orders: 4, viaCode: 0, revenue: 200 },
    ],
  );

  it('gộp cùng mạng xã hội (qua CTV và tự vào); lượt bấm chỉ tính dòng CTV', () => {
    expect(channelSlices(rows, 'revenue').map((s) => [s.key, s.value])).toEqual([['facebook', 800], ['direct', 200], ['tiktok', 100]]);
    expect(channelSlices(rows, 'visits').map((s) => [s.key, s.value])).toEqual([['facebook', 35], ['tiktok', 30], ['direct', 0]]);
    expect(channelSlices(rows, 'clicks').map((s) => [s.key, s.value])).toEqual([['tiktok', 30], ['facebook', 15]]);
  });

  it('mỗi team một thanh chia theo kênh, cùng thứ tự kênh với biểu đồ tròn', () => {
    const order = channelSlices(rows, 'clicks').map((s) => s.key);
    const bars = teamBars(rows, 'clicks', order);
    expect(bars.map((b) => [b.affiliateId, b.total])).toEqual([['a', 40], ['b', 5]]);
    expect(bars[0].segments.map((s) => s.key)).toEqual(['tiktok', 'facebook']);
    expect(teamBars(rows, 'revenue', []).find((b) => b.affiliateId === 'a')?.total).toBe(600);
  });
});

describe('xếp hạng nguồn theo từng cột', () => {
  const rows = mergeSources(
    [act('a', 'facebook', 10), act('a', 'zalo', 30), act('b', 'facebook', 30), act(null, null, 40, 'facebook'), act(null, null, 5, 'direct')],
    [
      { affiliateId: 'a', channelCode: 'facebook', source: null, orders: 2, viaCode: 1, revenue: 500000 },
      { affiliateId: 'b', channelCode: 'facebook', source: null, orders: 1, viaCode: 0, revenue: 500000 },
      { affiliateId: null, channelCode: null, source: 'facebook', orders: 1, viaCode: 0, revenue: 200000 },
    ],
  );

  it('từng dòng: cao nhất trước, bằng nhau cùng hạng; số 0 không có hạng, đứng cuối', () => {
    const r = rankSources(groupSources(rows, 'row'), 'revenue');
    expect(r.map((g) => [g.key, g.rank])).toEqual([
      ['a|facebook|', 1], ['b|facebook|', 1], ['||facebook', 3], ['a|zalo|', null], ['||direct', null],
    ]);
    expect(r[0]).toMatchObject({ affiliateId: 'a', label: 'Facebook', orders: 2, viaCode: 1 });
  });

  it('lượt bấm link: khách tự vào không áp dụng (không có hạng)', () => {
    const r = rankSources(groupSources(rows, 'row'), 'clicks');
    expect(r.map((g) => [g.key, g.rank])).toEqual([
      ['b|facebook|', 1], ['a|zalo|', 1], ['a|facebook|', 3], ['||facebook', null], ['||direct', null],
    ]);
    expect(rankValue(r[3], 'clicks')).toBeNull();
  });

  it('gộp theo team: cộng các kênh của team; khách tự vào là một dòng', () => {
    const r = rankSources(groupSources(rows, 'team'), 'visits');
    expect(r.map((g) => [g.key, g.visits, g.rank])).toEqual([['', 45, 1], ['a', 40, 2], ['b', 30, 3]]);
    expect(r.find((g) => g.key === 'a')).toMatchObject({ label: 'Facebook, Zalo', orders: 2, revenue: 500000, direct: false });
    expect(r.find((g) => g.key === '')).toMatchObject({ affiliateId: null, direct: true });
  });

  it('mở một team: từng kênh của team đó, xếp theo cột đang xếp; khách tự vào tách theo nguồn', () => {
    expect(sourceChildren(rows, 'a', 'visits').map((g) => [g.label, g.visits])).toEqual([['Zalo', 30], ['Facebook', 10]]);
    expect(sourceChildren(rows, 'a', 'revenue').map((g) => g.label)).toEqual(['Facebook', 'Zalo']);
    expect(sourceChildren(rows, '', 'visits').map((g) => g.key)).toEqual(['||facebook', '||direct']);
  });

  it('gộp theo kênh: cùng mạng xã hội qua CTV và tự vào gộp chung', () => {
    const r = rankSources(groupSources(rows, 'channel'), 'orders');
    expect(r[0]).toMatchObject({ key: 'facebook', label: 'Facebook', orders: 4, revenue: 1200000, clicks: 40, rank: 1, direct: false, detail: '2 team/CTV · khách tự vào', affiliateId: null });
    expect(r.map((g) => g.key)).toEqual(['facebook', 'zalo', 'direct']);
    expect(rankValue(r.find((g) => g.key === 'direct')!, 'clicks')).toBeNull();
  });
});
