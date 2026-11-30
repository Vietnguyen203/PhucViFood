import { describe, expect, it } from 'vitest';
import { computeDiscount, evaluateVoucher, type VoucherRule } from '../../src/vouchers/voucher-rules';

const rule = (over: Partial<VoucherRule> = {}): VoucherRule => ({
  discountType: 'PERCENT', discountValue: 10n, maxDiscount: null, minSubtotal: 0n, usageLimit: null, usedCount: 0, startsAt: null, endsAt: null, isActive: true, ...over,
});
const NOW = new Date('2026-11-30T05:00:00Z');

describe('số tiền giảm', () => {
  it('giảm theo % làm tròn xuống', () => {
    expect(computeDiscount(rule(), 505_000n)).toBe(50_500n);
    expect(computeDiscount(rule({ discountValue: 15n }), 99_999n)).toBe(14_999n);
  });
  it('có trần thì không vượt trần', () => {
    expect(computeDiscount(rule({ maxDiscount: 30_000n }), 1_000_000n)).toBe(30_000n);
    expect(computeDiscount(rule({ maxDiscount: 30_000n }), 100_000n)).toBe(10_000n);
  });
  it('giảm cố định, nhưng không vượt giá trị sản phẩm', () => {
    expect(computeDiscount(rule({ discountType: 'FIXED', discountValue: 50_000n }), 200_000n)).toBe(50_000n);
    expect(computeDiscount(rule({ discountType: 'FIXED', discountValue: 50_000n }), 30_000n)).toBe(30_000n);
  });
  it('100% chỉ giảm đúng giá trị sản phẩm', () => {
    expect(computeDiscount(rule({ discountValue: 100n }), 123_000n)).toBe(123_000n);
  });
});

describe('mã dùng được không', () => {
  it('hợp lệ trả số tiền giảm', () => {
    expect(evaluateVoucher(rule(), 200_000n, NOW)).toEqual({ ok: true, discount: 20_000n });
  });
  it.each([
    ['đã tắt', { isActive: false }, 'không áp dụng'],
    ['chưa đến giờ', { startsAt: new Date('2026-12-01T00:00:00Z') }, 'chưa đến'],
    ['hết hạn', { endsAt: new Date('2026-11-30T05:00:00Z') }, 'hết hạn'],
    ['hết lượt', { usageLimit: 5, usedCount: 5 }, 'hết lượt'],
    ['chưa đủ tối thiểu', { minSubtotal: 300_000n }, '300'],
  ] as Array<[string, Partial<VoucherRule>, string]>)('từ chối: %s', (_n, over, text) => {
    const r = evaluateVoucher(rule(over), 200_000n, NOW);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toContain(text);
  });
  it('còn lượt, đúng khung giờ, đủ tối thiểu thì dùng được (biên)', () => {
    const v = rule({ usageLimit: 5, usedCount: 4, minSubtotal: 200_000n, startsAt: NOW, endsAt: new Date('2026-11-30T05:00:01Z') });
    expect(evaluateVoucher(v, 200_000n, NOW).ok).toBe(true);
  });
});
