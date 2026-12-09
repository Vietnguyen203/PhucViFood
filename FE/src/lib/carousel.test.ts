import { describe, expect, it } from 'vitest';
import { swipeStep, wrapIndex } from './carousel';

describe('wrapIndex', () => {
  it('giữ nguyên chỉ số hợp lệ', () => {
    expect(wrapIndex(0, 3)).toBe(0);
    expect(wrapIndex(2, 3)).toBe(2);
  });
  it('quá cuối thì về đầu, trước đầu thì sang cuối', () => {
    expect(wrapIndex(3, 3)).toBe(0);
    expect(wrapIndex(-1, 3)).toBe(2);
    expect(wrapIndex(7, 3)).toBe(1);
  });
  it('không có slide thì trả 0', () => {
    expect(wrapIndex(5, 0)).toBe(0);
  });
});

describe('swipeStep', () => {
  it('vuốt trái sang slide sau, vuốt phải về slide trước', () => {
    expect(swipeStep(-80, 5)).toBe(1);
    expect(swipeStep(80, -5)).toBe(-1);
  });
  it('vuốt ngắn hoặc chủ yếu dọc thì không chuyển', () => {
    expect(swipeStep(-20, 0)).toBe(0);
    expect(swipeStep(-60, 90)).toBe(0);
    expect(swipeStep(50, 50)).toBe(0);
  });
});
