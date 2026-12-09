import { describe, expect, it } from 'vitest';
import { mergeParams, parseSort } from './productSorts';

describe('parseSort', () => {
  it('nhận các khóa hợp lệ, lạ thì về mới nhất', () => {
    expect(parseSort('price')).toBe('price');
    expect(parseSort('-price')).toBe('-price');
    expect(parseSort('hack')).toBe('-createdAt');
    expect(parseSort(null)).toBe('-createdAt');
  });
});

describe('mergeParams', () => {
  it('đặt, thay và bỏ tham số; mặc định thì không ghi lên đường dẫn', () => {
    const p = new URLSearchParams('category=fast-food&sort=price');
    expect(mergeParams(p, { sort: '-price' }).toString()).toBe('category=fast-food&sort=-price');
    expect(mergeParams(p, { category: '' }).toString()).toBe('sort=price');
    expect(mergeParams(p, { sort: '-createdAt' }).toString()).toBe('category=fast-food');
    expect(p.toString()).toBe('category=fast-food&sort=price'); // không sửa bản gốc
  });
});
