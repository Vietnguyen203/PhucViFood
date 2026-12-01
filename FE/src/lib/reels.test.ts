import { describe, expect, it } from 'vitest';
import { stepIndex, swipeStep, wheelStep } from './reels';

describe('chuyển video', () => {
  it('đi tới, lui lại trong danh sách', () => {
    expect(stepIndex(0, 1, 3)).toBe(1);
    expect(stepIndex(2, -1, 3)).toBe(1);
  });
  it('đứng yên ở đầu và cuối, không vòng lại', () => {
    expect(stepIndex(0, -1, 3)).toBe(0);
    expect(stepIndex(2, 1, 3)).toBe(2);
  });
  it('danh sách rỗng không lỗi', () => {
    expect(stepIndex(0, 1, 0)).toBe(0);
  });
});

describe('vuốt', () => {
  it('vuốt lên là video sau, vuốt xuống là video trước', () => {
    expect(swipeStep(5, -120)).toBe(1);
    expect(swipeStep(-8, 90)).toBe(-1);
  });
  it('vuốt ngang: trái là sau, phải là trước', () => {
    expect(swipeStep(-100, 10)).toBe(1);
    expect(swipeStep(100, -10)).toBe(-1);
  });
  it('chạm nhẹ hoặc vuốt ngắn thì bỏ qua', () => {
    expect(swipeStep(10, -20)).toBe(0);
    expect(swipeStep(0, 0)).toBe(0);
  });
});

describe('bánh xe chuột', () => {
  it('cuộn xuống là video sau, lên là trước, nhẹ quá thì bỏ qua', () => {
    expect(wheelStep(120)).toBe(1);
    expect(wheelStep(-100)).toBe(-1);
    expect(wheelStep(8)).toBe(0);
  });
});
