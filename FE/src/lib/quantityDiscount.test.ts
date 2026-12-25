import { describe, expect, it } from 'vitest';
import { discountedPrice, parseDrafts, quantityDiscountPercent, quantityDiscountsProblem } from './quantityDiscount';

describe('giảm theo số lượng', () => {
  const tiers = [{ minQuantity: 3, percent: 10 }, { minQuantity: 5, percent: 15 }];

  it('lấy bậc cao nhất đã đạt', () => {
    expect([2, 3, 4, 5, 9].map((q) => quantityDiscountPercent(tiers, q))).toEqual([0, 10, 10, 15, 15]);
    expect(quantityDiscountPercent(undefined, 9)).toBe(0);
  });

  it('làm tròn giống backend', () => {
    expect(discountedPrice(339_000, 10)).toBe(305_100);
    expect(discountedPrice(99_999, 15)).toBe(85_000);
  });

  it('kiểm tra bậc admin nhập', () => {
    expect(quantityDiscountsProblem([{ minQuantity: '3', percent: '10' }, { minQuantity: '', percent: '' }])).toBeNull();
    expect(parseDrafts([{ minQuantity: '3', percent: '10' }, { minQuantity: '', percent: '' }])).toEqual([{ minQuantity: 3, percent: 10 }]);
    expect(quantityDiscountsProblem([{ minQuantity: '1', percent: '10' }])).toMatch(/từ 2/);
    expect(quantityDiscountsProblem([{ minQuantity: '3', percent: '' }])).toMatch(/từ 2/);
    expect(quantityDiscountsProblem([{ minQuantity: '5', percent: '8' }, { minQuantity: '3', percent: '10' }])).toMatch(/nhiều hơn/);
    expect(quantityDiscountsProblem([{ minQuantity: '3', percent: '8' }, { minQuantity: '3', percent: '10' }])).toMatch(/cùng số lượng/);
  });
});

describe('hasOffer', () => {
  it('có giảm giá hoặc có bậc mua nhiều thì là ưu đãi', async () => {
    const { hasOffer } = await import('./quantityDiscount');
    expect(hasOffer({ discountPercent: 10 })).toBe(true);
    expect(hasOffer({ discountPercent: 0, quantityDiscounts: [{ minQuantity: 3, percent: 10 }] })).toBe(true);
    expect(hasOffer({ discountPercent: 0, quantityDiscounts: [] })).toBe(false);
  });
});
