import { describe, expect, it } from 'vitest';
import { formatPhone, phoneError } from './consultation';

describe('yêu cầu tư vấn', () => {
  it('hiện SĐT dạng dễ đọc', () => {
    expect(formatPhone('+84912345678')).toBe('0912 345 678');
    expect(formatPhone('lạ')).toBe('lạ');
  });
  it('báo lỗi SĐT ngay ở trình duyệt', () => {
    expect(phoneError('')).toBe('Vui lòng nhập số điện thoại.');
    expect(phoneError('12345')).toMatch(/chưa đúng/);
    expect(phoneError('0912 345 678')).toBeNull();
    expect(phoneError('+84 912-345-678')).toBeNull();
  });
});
