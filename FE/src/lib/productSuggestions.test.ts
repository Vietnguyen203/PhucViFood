import { describe, expect, it } from 'vitest';
import { combosContaining, mergeSuggestions } from './productSuggestions';
import type { Product } from './types';

const p = (id: string, extra: Partial<Product> = {}) => ({ id, name: id, isCombo: false, comboItems: [], ...extra }) as unknown as Product;
const item = (productId: string, quantity = 1) => ({ productId, name: `Món ${productId}`, quantity, imageUrl: null, unit: null, slug: productId });

describe('combosContaining', () => {
  it('chỉ lấy combo có món đó, giữ thứ tự, tối đa limit', () => {
    const list = [p('c1', { isCombo: true, comboItems: [item('a')] }), p('c2', { isCombo: true, comboItems: [item('b')] }), p('c3', { isCombo: true, comboItems: [item('b'), item('a', 2)] }), p('x', { comboItems: [item('a')] })];
    expect(combosContaining(list, 'a').map((c) => c.id)).toEqual(['c1', 'c3']);
    expect(combosContaining(list, 'a', 1).map((c) => c.id)).toEqual(['c1']);
    expect(combosContaining(list, 'z')).toEqual([]);
  });
});

describe('mergeSuggestions', () => {
  it('ưu tiên danh sách đầu, bỏ sản phẩm đang xem và trùng, cắt theo limit', () => {
    const out = mergeSuggestions([[p('self'), p('a')], [p('a'), p('b'), p('c')], [p('d')]], 'self', 3);
    expect(out.map((x) => x.id)).toEqual(['a', 'b', 'c']);
  });
  it('thiếu thì trả ít hơn', () => {
    expect(mergeSuggestions([[p('self')], []], 'self', 4)).toEqual([]);
  });
});
