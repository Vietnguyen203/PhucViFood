import { describe, expect, it } from 'vitest';
import { aspectRatio, dragBox, frameSize, initialBox, outputSize, rotatedSize, type Box } from './imageEdit';

describe('xoay và tỷ lệ', () => {
  it('xoay lẻ lần 90° thì đổi chiều', () => {
    expect(rotatedSize(400, 300, 0)).toEqual({ width: 400, height: 300 });
    expect(rotatedSize(400, 300, 1)).toEqual({ width: 300, height: 400 });
    expect(rotatedSize(400, 300, 2)).toEqual({ width: 400, height: 300 });
    expect(rotatedSize(400, 300, 3)).toEqual({ width: 300, height: 400 });
  });
  it('tỷ lệ khung', () => {
    expect(aspectRatio('original', 400, 200)).toBe(2);
    expect(aspectRatio('1:1', 400, 200)).toBe(1);
    expect(aspectRatio('3:4', 400, 200)).toBe(0.75);
    expect(aspectRatio('3:1', 400, 200)).toBe(3);
    expect(aspectRatio('16:9', 1, 1)).toBeCloseTo(16 / 9);
    expect(aspectRatio('free', 400, 200)).toBeNull();
  });
});

const inside = (b: Box, W: number, H: number) => {
  expect(b.x).toBeGreaterThanOrEqual(-1e-9); expect(b.y).toBeGreaterThanOrEqual(-1e-9);
  expect(b.x + b.w).toBeLessThanOrEqual(W + 1e-9); expect(b.y + b.h).toBeLessThanOrEqual(H + 1e-9);
};

describe('khung cắt ban đầu', () => {
  it('lớn nhất đúng tỷ lệ, nằm giữa; tự do lấy cả ảnh', () => {
    expect(initialBox(1000, 500, 1)).toEqual({ x: 250, y: 0, w: 500, h: 500 });
    expect(initialBox(1000, 500, 3)).toEqual({ x: 0, y: 500 / 2 - 1000 / 6, w: 1000, h: 1000 / 3 });
    expect(initialBox(1000, 500, null)).toEqual({ x: 0, y: 0, w: 1000, h: 500 });
  });
});

describe('kéo khung tự do', () => {
  const b = { x: 100, y: 100, w: 400, h: 200 };
  it('kéo cạnh phải, cạnh trên, góc trái dưới', () => {
    expect(dragBox(b, 'e', 50, 999, 1000, 500, null, 20)).toEqual({ x: 100, y: 100, w: 450, h: 200 });
    expect(dragBox(b, 'n', 0, -40, 1000, 500, null, 20)).toEqual({ x: 100, y: 60, w: 400, h: 240 });
    expect(dragBox(b, 'sw', -30, 20, 1000, 500, null, 20)).toEqual({ x: 70, y: 100, w: 430, h: 220 });
  });
  it('không ra ngoài ảnh, không nhỏ hơn tối thiểu', () => {
    inside(dragBox(b, 'se', 5000, 5000, 1000, 500, null, 20), 1000, 500);
    expect(dragBox(b, 'w', 5000, 0, 1000, 500, null, 20).w).toBe(20);
    expect(dragBox(b, 'move', -999, 999, 1000, 500, null, 20)).toEqual({ x: 0, y: 300, w: 400, h: 200 });
  });
});

describe('kéo khung khóa tỷ lệ', () => {
  const b = { x: 100, y: 100, w: 300, h: 100 }; // 3:1
  it('kéo góc giữ góc đối diện và tỷ lệ', () => {
    const r = dragBox(b, 'se', 60, 0, 1000, 500, 3, 20);
    expect(r).toEqual({ x: 100, y: 100, w: 360, h: 120 });
    const l = dragBox(b, 'nw', -30, 0, 1000, 500, 3, 20);
    expect(l.x + l.w).toBe(400); expect(l.y + l.h).toBe(200); expect(l.w / l.h).toBeCloseTo(3);
  });
  it('kéo cạnh giữ cạnh đối diện, căn giữa theo chiều kia', () => {
    const r = dragBox(b, 'e', 30, 0, 1000, 500, 3, 20);
    expect(r.x).toBe(100); expect(r.w).toBe(330); expect(r.y + r.h / 2).toBeCloseTo(150);
    const s = dragBox(b, 's', 0, 20, 1000, 500, 3, 20);
    expect(s.y).toBe(100); expect(s.h).toBe(120); expect(s.x + s.w / 2).toBeCloseTo(250);
  });
  it('kéo quá thì dừng ở mép ảnh, vẫn đúng tỷ lệ', () => {
    for (const hd of ['se', 'nw', 'ne', 'sw', 'e', 'w', 'n', 's'] as const) {
      const r = dragBox(b, hd, 9999 * (hd.includes('w') ? -1 : 1), 9999 * (hd.includes('n') ? -1 : 1), 1000, 500, 3, 20);
      inside(r, 1000, 500); expect(r.w / r.h).toBeCloseTo(3);
    }
  });
});

describe('xuất ảnh', () => {
  it('thu nhỏ cho cạnh dài không quá giới hạn, không phóng to', () => {
    expect(outputSize({ w: 2000, h: 1000 }, 1000)).toEqual({ width: 1000, height: 500 });
    expect(outputSize({ w: 300, h: 200 }, 1000)).toEqual({ width: 300, height: 200 });
    expect(outputSize({ w: 0.2, h: 0.2 }, 1000)).toEqual({ width: 1, height: 1 });
  });
  it('khung xem trước vừa hộp theo tỷ lệ', () => {
    expect(frameSize(2, 400, 300)).toEqual({ width: 400, height: 200 });
    expect(frameSize(0.5, 400, 300)).toEqual({ width: 150, height: 300 });
    expect(frameSize(4 / 3, 400, 300)).toEqual({ width: 400, height: 300 });
  });
});
