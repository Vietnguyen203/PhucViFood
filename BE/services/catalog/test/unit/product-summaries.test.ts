import { describe, expect, it } from 'vitest';
import { availabilityOf, MAX_SUMMARY_IDS, parseSummaryIds } from '../../src/products/product-summaries';

const id = (n: number) => `01930000-0000-7000-8000-${String(n).padStart(12, '0')}`;

describe('parseSummaryIds', () => {
  it('tách theo dấu phẩy, bỏ trùng, chữ thường', () => {
    expect(parseSummaryIds(` ${id(1).toUpperCase()},${id(2)},,${id(1)} `)).toEqual([id(1), id(2)]);
  });
  it('rỗng, sai định dạng, quá nhiều mã thì 400', () => {
    expect(() => parseSummaryIds(undefined)).toThrow();
    expect(() => parseSummaryIds('abc')).toThrow();
    expect(() => parseSummaryIds(Array.from({ length: MAX_SUMMARY_IDS + 1 }, (_, i) => id(i)).join(','))).toThrow();
    expect(parseSummaryIds(Array.from({ length: MAX_SUMMARY_IDS }, (_, i) => id(i)).join(','))).toHaveLength(MAX_SUMMARY_IDS);
  });
});

describe('availabilityOf', () => {
  const on = { isActive: true, deletedAt: null };
  it('đang bán, ẩn, danh mục tắt, đã xóa', () => {
    expect(availabilityOf({ isVisible: true, deletedAt: null, category: on })).toBe('ACTIVE');
    expect(availabilityOf({ isVisible: true, deletedAt: null, category: null })).toBe('ACTIVE');
    expect(availabilityOf({ isVisible: false, deletedAt: null, category: on })).toBe('HIDDEN');
    expect(availabilityOf({ isVisible: true, deletedAt: null, category: { isActive: false, deletedAt: null } })).toBe('HIDDEN');
    expect(availabilityOf({ isVisible: true, deletedAt: new Date(), category: on })).toBe('DELETED');
    expect(availabilityOf({ isVisible: true, deletedAt: null, category: on, landingPage: { isPublished: false } })).toBe('HIDDEN');
    expect(availabilityOf({ isVisible: true, deletedAt: null, category: on, landingPage: { isPublished: true } })).toBe('ACTIVE');
  });
});
