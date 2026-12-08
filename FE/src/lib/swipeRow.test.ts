import { describe, expect, it } from 'vitest';
import { nearestIndex } from './swipeRow';

describe('nearestIndex', () => {
  it('chọn thẻ có mép trái gần vị trí cuộn nhất', () => {
    expect(nearestIndex([0, 300, 600], 0)).toBe(0);
    expect(nearestIndex([0, 300, 600], 140)).toBe(0);
    expect(nearestIndex([0, 300, 600], 160)).toBe(1);
    expect(nearestIndex([0, 300, 600], 900)).toBe(2);
  });
  it('hàng rỗng thì 0', () => {
    expect(nearestIndex([], 50)).toBe(0);
  });
});
