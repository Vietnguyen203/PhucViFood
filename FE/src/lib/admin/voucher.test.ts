import { describe, expect, it } from 'vitest';
import { describeDiscount, fromLocalInput, toLocalInput, voucherState } from './voucher';

const base = { isActive: true, startsAt: null, endsAt: null, usageLimit: null, usedCount: 0 };
const NOW = new Date('2026-11-30T05:00:00Z');

describe('mô tả mức giảm', () => {
  it('theo % có hoặc không có trần', () => {
    expect(describeDiscount({ discountType: 'PERCENT', discountValue: 10, maxDiscount: null })).toBe('Giảm 10%');
    expect(describeDiscount({ discountType: 'PERCENT', discountValue: 10, maxDiscount: 30_000 })).toBe('Giảm 10% (tối đa 30.000₫)');
  });
  it('giảm cố định', () => {
    expect(describeDiscount({ discountType: 'FIXED', discountValue: 50_000, maxDiscount: null })).toBe('Giảm 50.000₫');
  });
});

describe('tình trạng mã', () => {
  it.each([
    ['đang dùng được', base, 'live'],
    ['đã tắt', { ...base, isActive: false }, 'off'],
    ['chưa đến giờ', { ...base, startsAt: '2026-12-01T00:00:00Z' }, 'scheduled'],
    ['hết hạn', { ...base, endsAt: '2026-11-30T05:00:00Z' }, 'expired'],
    ['hết lượt', { ...base, usageLimit: 3, usedCount: 3 }, 'used-up'],
    ['còn lượt', { ...base, usageLimit: 3, usedCount: 2 }, 'live'],
  ] as const)('%s', (_n, v, state) => {
    expect(voucherState(v, NOW)).toBe(state);
  });
  it('tắt thắng mọi tình trạng khác', () => {
    expect(voucherState({ ...base, isActive: false, endsAt: '2020-01-01T00:00:00Z' }, NOW)).toBe('off');
  });
});

describe('ô ngày giờ', () => {
  it('đi và về giữ nguyên thời điểm', () => {
    const iso = '2026-12-01T03:30:00.000Z';
    expect(fromLocalInput(toLocalInput(iso))).toBe(iso);
  });
  it('rỗng hoặc sai thì không có giá trị', () => {
    expect(toLocalInput(null)).toBe('');
    expect(toLocalInput('abc')).toBe('');
    expect(fromLocalInput('')).toBeNull();
    expect(fromLocalInput('abc')).toBeNull();
  });
});
