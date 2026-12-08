import { describe, expect, it } from 'vitest';
import { freeShipHint, pushRecent, readRecent, RECENT_KEY, RECENT_MAX } from './productExtras';
import { MemoryStore } from './storage';

describe('freeShipHint', () => {
  it('tính phần còn thiếu trên giỏ cộng số đang chọn', () => {
    expect(freeShipHint(100_000, 48_000, 500_000)).toEqual({ reached: false, remaining: 352_000, percent: 30 });
  });
  it('đủ ngưỡng thì reached, phần trăm không quá 100', () => {
    expect(freeShipHint(450_000, 96_000, 500_000)).toEqual({ reached: true, remaining: 0, percent: 100 });
    expect(freeShipHint(0, 500_000, 500_000).reached).toBe(true);
  });
});

describe('sản phẩm đã xem', () => {
  const p = (n: number) => ({ id: `id${n}`, slug: `sp-${n}`, name: `SP ${n}`, imageUrl: null });
  it('mới nhất lên đầu, không trùng, tối đa RECENT_MAX', () => {
    const s = new MemoryStore();
    pushRecent(s, p(1)); pushRecent(s, p(2)); pushRecent(s, p(1));
    expect(readRecent(s).map((r) => r.id)).toEqual(['id1', 'id2']);
    for (let i = 0; i < 20; i++) pushRecent(s, p(i));
    expect(readRecent(s)).toHaveLength(RECENT_MAX);
    expect(readRecent(s)[0].id).toBe('id19');
  });
  it('dữ liệu hỏng hoặc sai dạng thì bỏ qua', () => {
    const s = new MemoryStore();
    s.setItem(RECENT_KEY, '{x');
    expect(readRecent(s)).toEqual([]);
    s.setItem(RECENT_KEY, JSON.stringify([{ id: 'a', slug: '', name: 'x' }, { id: 'b', slug: 'b', name: 'B', imageUrl: 5, price: 1 }, null]));
    expect(readRecent(s)).toEqual([{ id: 'b', slug: 'b', name: 'B', imageUrl: null }]);
  });
});
