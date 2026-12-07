import { describe, expect, it } from 'vitest';
import { comboDraftProblem, comboRetailTotal, comboSummary } from './combo';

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
