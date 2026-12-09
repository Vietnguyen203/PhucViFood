import { describe, expect, it } from 'vitest';
import { dayCountText, groupByDay, isSortedByPlacedAt, vnDayKey, vnDayLabel, vnTime } from './orderDays';

describe('ngày theo giờ Việt Nam', () => {
  it('17:00 UTC trở đi đã sang ngày hôm sau ở Việt Nam', () => {
    expect(vnDayKey('2026-12-08T16:59:59Z')).toBe('2026-12-08');
    expect(vnDayKey('2026-12-08T17:00:00Z')).toBe('2026-12-09');
    expect(vnTime('2026-12-08T17:05:09Z')).toBe('00:05:09');
  });

  it('nhãn ngày có thứ, ngày dd/mm/yyyy, thêm Hôm nay / Hôm qua', () => {
    const now = new Date('2026-12-09T03:00:00Z'); // 10:00 ngày 09/12 giờ VN
    expect(vnDayLabel('2026-12-09', now)).toBe('Hôm nay · Thứ Tư, 09/12/2026');
    expect(vnDayLabel('2026-12-08', now)).toBe('Hôm qua · Thứ Ba, 08/12/2026');
    expect(vnDayLabel('2026-12-06', now)).toBe('Chủ nhật, 06/12/2026');
  });
});

describe('nhóm đơn theo ngày', () => {
  const o = (id: string, placedAt: string) => ({ id, placedAt });
  const items = [o('a', '2026-12-09T03:00:00Z'), o('b', '2026-12-08T18:00:00Z'), o('c', '2026-12-08T10:00:00Z'), o('d', '2026-12-07T01:00:00Z')];

  it('gom đơn liền nhau cùng ngày, giữ thứ tự', () => {
    const g = groupByDay(items, (x) => x.placedAt);
    expect(g.map((x) => [x.key, x.items.map((i) => i.id)])).toEqual([
      ['2026-12-09', ['a', 'b']],
      ['2026-12-08', ['c']],
      ['2026-12-07', ['d']],
    ]);
    expect(g.every((x) => !x.partial)).toBe(true);
  });

  it('đánh dấu ngày bị cắt sang trang khác', () => {
    const mid = groupByDay(items, (x) => x.placedAt, 2, 3);
    expect(mid.map((x) => x.partial)).toEqual([true, false, true]);
    expect(dayCountText(mid[0])).toBe('2 đơn ở trang này');
    expect(dayCountText(mid[1])).toBe('1 đơn');
    expect(groupByDay(items, (x) => x.placedAt, 3, 3).map((x) => x.partial)).toEqual([true, false, false]);
    expect(groupByDay([], (x: { placedAt: string }) => x.placedAt, 2, 3)).toEqual([]);
  });

  it('chỉ nhóm khi sắp theo thời điểm đặt', () => {
    expect(isSortedByPlacedAt(undefined)).toBe(true);
    expect(isSortedByPlacedAt('placedAt')).toBe(true);
    expect(isSortedByPlacedAt('-totalAmount')).toBe(false);
  });
});
