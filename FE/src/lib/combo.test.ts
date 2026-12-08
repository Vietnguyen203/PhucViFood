import { describe, expect, it } from 'vitest';
import { COMBO_MAX_ITEMS, comboDraftProblem, comboRetailTotal, comboSummary, toggleComboLine } from './combo';

describe('combo', () => {
  it('tóm tắt món trong set', () => {
    expect(comboSummary([{ name: 'Miến gà', quantity: 2 }, { name: 'Bò xuyên tiêu', quantity: 1 }])).toBe('2 × Miến gà, 1 × Bò xuyên tiêu');
  });
  it('tổng giá lẻ; thiếu giá hoặc số lượng sai thì null', () => {
    const price = (id: string) => ({ a: 100_000, b: 50_000 } as Record<string, number>)[id];
    expect(comboRetailTotal([{ productId: 'a', quantity: '2' }, { productId: 'b', quantity: '1' }], price)).toBe(250_000);
    expect(comboRetailTotal([{ productId: 'x', quantity: '1' }], price)).toBeNull();
    expect(comboRetailTotal([{ productId: 'a', quantity: '0' }], price)).toBeNull();
    expect(comboRetailTotal([], price)).toBeNull();
  });
  it('báo lỗi combo trống, trùng món, số lượng sai', () => {
    expect(comboDraftProblem([{ productId: '', quantity: '1' }])).toMatch(/ít nhất 1 món/);
    expect(comboDraftProblem([{ productId: 'a', quantity: '1' }, { productId: 'a', quantity: '2' }])).toMatch(/một lần/);
    expect(comboDraftProblem([{ productId: 'a', quantity: '100' }])).toMatch(/1 đến 99/);
    expect(comboDraftProblem([{ productId: 'a', quantity: '2' }, { productId: '', quantity: '1' }])).toBeNull();
  });
});

describe('toggleComboLine', () => {
  it('tick thì thêm cuối với số lượng 1, tick lại không nhân đôi', () => {
    const a = toggleComboLine([], 'a', true);
    expect(a).toEqual([{ productId: 'a', quantity: '1' }]);
    expect(toggleComboLine(a, 'a', true)).toBe(a);
    expect(toggleComboLine(a, 'b', true).map((l) => l.productId)).toEqual(['a', 'b']);
  });
  it('bỏ tick thì gỡ món, giữ số lượng các món còn lại', () => {
    expect(toggleComboLine([{ productId: 'a', quantity: '3' }, { productId: 'b', quantity: '1' }], 'b', false)).toEqual([{ productId: 'a', quantity: '3' }]);
  });
  it('đủ số món tối đa thì không thêm nữa', () => {
    const full = Array.from({ length: COMBO_MAX_ITEMS }, (_, i) => ({ productId: `p${i}`, quantity: '1' }));
    expect(toggleComboLine(full, 'x', true)).toBe(full);
  });
});
