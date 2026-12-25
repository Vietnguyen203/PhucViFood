import { describe, expect, it } from 'vitest';
import { discountedUnitPrice, normalizeQuantityDiscounts, quantityDiscountPercent, readQuantityDiscounts } from '../../src/products/quantity-discounts';

describe('giảm theo số lượng', () => {
  const tiers = [{ minQuantity: 3, percent: 10 }, { minQuantity: 5, percent: 15 }];

  it('lấy bậc cao nhất đã đạt', () => {
    expect([1, 2, 3, 4, 5, 99].map((q) => quantityDiscountPercent(tiers, q))).toEqual([0, 0, 10, 10, 15, 15]);
    expect(quantityDiscountPercent([], 10)).toBe(0);
  });

  it('đơn giá sau giảm là số nguyên, tiền giảm làm tròn xuống', () => {
    expect(discountedUnitPrice(339_000n, 10)).toBe(305_100n);
    expect(discountedUnitPrice(99_999n, 15)).toBe(85_000n); // giảm 14.999,85 -> 14.999
    expect(discountedUnitPrice(100_000n, 0)).toBe(100_000n);
  });

  it('chuẩn hóa: sắp tăng dần, chặn trùng số lượng và bậc sau giảm ít hơn', () => {
    expect(normalizeQuantityDiscounts([{ minQuantity: 5, percent: 15 }, { minQuantity: 3, percent: 10 }])).toEqual(tiers);
    expect(() => normalizeQuantityDiscounts([{ minQuantity: 3, percent: 10 }, { minQuantity: 3, percent: 12 }])).toThrow();
    expect(() => normalizeQuantityDiscounts([{ minQuantity: 3, percent: 10 }, { minQuantity: 5, percent: 10 }])).toThrow();
  });

  it('đọc cột JSON: bỏ phần tử sai dạng', () => {
    expect(readQuantityDiscounts([{ minQuantity: 5, percent: 15 }, { minQuantity: 1, percent: 5 }, 'x', { minQuantity: 3, percent: 10 }])).toEqual(tiers);
    expect(readQuantityDiscounts(null)).toEqual([]);
  });
});
