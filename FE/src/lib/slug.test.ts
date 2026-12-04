import { describe, expect, it } from 'vitest';
import { slugify } from './slug';

describe('slugify', () => {
  it('bỏ dấu, chữ thường, gạch ngang', () => {
    expect(slugify('Quà Tết 2027')).toBe('qua-tet-2027');
    expect(slugify('  Đặc sản -- Đà Lạt!! ')).toBe('dac-san-da-lat');
    expect(slugify('Quà Noel (bản sao)')).toBe('qua-noel-ban-sao');
  });
  it('rỗng khi không có chữ, cắt độ dài không để gạch cuối', () => {
    expect(slugify('!!!')).toBe('');
    expect(slugify('a b'.repeat(40), 10)).toBe('a-ba-ba-ba');
  });
});
