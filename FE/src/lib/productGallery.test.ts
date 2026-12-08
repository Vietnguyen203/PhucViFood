import { describe, expect, it } from 'vitest';
import { appendImages, moveItem, productImages, wrapIndex } from './productGallery';

describe('productImages', () => {
  it('ảnh chính trước, bỏ rỗng và trùng', () => {
    expect(productImages({ imageUrl: 'a', galleryUrls: ['b', 'a', ' ', 'c'] })).toEqual(['a', 'b', 'c']);
  });
  it('không có ảnh chính hoặc API cũ chưa có ảnh phụ', () => {
    expect(productImages({ imageUrl: null, galleryUrls: ['b'] })).toEqual(['b']);
    expect(productImages({ imageUrl: 'a' })).toEqual(['a']);
    expect(productImages({ imageUrl: null })).toEqual([]);
  });
});

describe('moveItem', () => {
  it('đổi chỗ với ảnh bên cạnh, ở mép thì giữ nguyên', () => {
    expect(moveItem(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c']);
    expect(moveItem(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'c', 'b']);
    expect(moveItem(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
    expect(moveItem(['a', 'b'], 1, 1)).toEqual(['a', 'b']);
  });
});

describe('appendImages', () => {
  it('thêm vào cuối, bỏ trùng, dừng ở giới hạn', () => {
    expect(appendImages(['a'], ['b', 'a', 'c'])).toEqual(['a', 'b', 'c']);
    expect(appendImages(['a', 'b'], ['c', 'd'], 3)).toEqual(['a', 'b', 'c']);
  });
});

describe('wrapIndex', () => {
  it('vòng lại đầu và cuối', () => {
    expect(wrapIndex(3, 3)).toBe(0);
    expect(wrapIndex(-1, 3)).toBe(2);
    expect(wrapIndex(0, 0)).toBe(0);
  });
});
