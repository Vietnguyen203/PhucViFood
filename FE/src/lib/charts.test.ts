import { describe, expect, it } from 'vitest';
import { axisLabelIndexes, axisTicks, donutSlices, linePath, nearestIndex, niceMax, percent, topWithOther } from './charts';

describe('trục biểu đồ', () => {
  it('đỉnh trục tròn số đẹp', () => {
    expect(niceMax(0)).toBe(1);
    expect(niceMax(3)).toBe(5);
    expect(niceMax(7)).toBe(10);
    expect(niceMax(13)).toBe(20);
    expect(niceMax(100)).toBe(100);
  });
  it('vạch chia là số nguyên', () => {
    expect(axisTicks(1)).toEqual([0, 1]);
    expect(axisTicks(20)).toEqual([0, 5, 10, 15, 20]);
  });
});

describe('biểu đồ đường', () => {
  it('gốc ở dưới, trải đều theo bề rộng', () => {
    expect(linePath([0, 5, 10], 100, 50, 10)).toBe('M0 50 L50 25 L100 0');
    expect(linePath([4], 100, 50, 10)).toBe('M50 30');
  });
  it('tìm điểm gần nhất', () => {
    expect(nearestIndex(0, 5, 100)).toBe(0);
    expect(nearestIndex(60, 5, 100)).toBe(2);
    expect(nearestIndex(500, 5, 100)).toBe(4);
  });
});

describe('biểu đồ tròn', () => {
  it('tỷ lệ đúng, bỏ lát 0', () => {
    const s = donutSlices([{ v: 3 }, { v: 0 }, { v: 1 }], (t) => t.v, 50, 50, 40, 25);
    expect(s.map((x) => x.share)).toEqual([0.75, 0.25]);
    expect(s.every((x) => x.path.startsWith('M'))).toBe(true);
  });
  it('một lát vẫn khép kín, không có dữ liệu thì rỗng', () => {
    expect(donutSlices([{ v: 2 }], (t) => t.v, 50, 50, 40, 25)[0].path.match(/M/g)).toHaveLength(2);
    expect(donutSlices([{ v: 0 }], (t) => t.v, 50, 50, 40, 25)).toEqual([]);
  });
  it('gộp phần đuôi thành Khác', () => {
    const items = [1, 5, 3, 2, 4].map((v) => ({ v, name: String(v) }));
    const r = topWithOther(items, (t) => t.v, 2, (rest) => ({ v: rest.reduce((s, t) => s + t.v, 0), name: 'Khác' }));
    expect(r.map((t) => t.name)).toEqual(['5', '4', 'Khác']);
    expect(r[2].v).toBe(6);
    expect(topWithOther(items.slice(0, 3), (t) => t.v, 2, () => ({ v: 0, name: 'Khác' }))).toHaveLength(3);
  });
  it('phần trăm', () => {
    expect(percent(0.256)).toBe('26%');
    expect(percent(0.004)).toBe('<1%');
    expect(percent(0)).toBe('0%');
  });
});

describe('axisLabelIndexes', () => {
  it('đủ chỗ thì ghi nhãn mọi mốc', () => expect([...axisLabelIndexes(5, 800)].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4]));
  it('chật thì thưa ra, luôn có mốc đầu và cuối, không sát mốc cuối', () => {
    const ids = [...axisLabelIndexes(30, 400)].sort((a, b) => a - b); // vừa 5 nhãn -> cách 6 mốc
    expect(ids).toEqual([0, 6, 12, 18, 29]);
  });
  it('không có mốc nào', () => expect(axisLabelIndexes(0, 500).size).toBe(0));
});
