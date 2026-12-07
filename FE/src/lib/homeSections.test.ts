import { describe, expect, it } from 'vitest';
import { excerpt } from './homeSections';

describe('trang chủ', () => {
  it('rút gọn mô tả ở ranh giới từ', () => {
    expect(excerpt(null)).toBe('');
    expect(excerpt('  Miến\n\ngà  ')).toBe('Miến gà');
    expect(excerpt('một hai ba bốn năm', 12)).toBe('một hai ba…');
  });
});
