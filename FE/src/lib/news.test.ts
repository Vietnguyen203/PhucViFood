import { describe, expect, it } from 'vitest';
import { formatArticleDate } from './news';

describe('ngày bài viết', () => {
  it('định dạng dd.mm.yyyy theo giờ Việt Nam', () => {
    expect(formatArticleDate('2026-11-29T10:00:00Z')).toBe('29.11.2026');
    expect(formatArticleDate('2026-11-29T18:00:00Z')).toBe('30.11.2026');
  });
  it('thiếu hoặc sai thì để trống', () => {
    expect(formatArticleDate(null)).toBe('');
    expect(formatArticleDate('khong-phai-ngay')).toBe('');
  });
});
