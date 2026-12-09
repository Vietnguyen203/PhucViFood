import { describe, expect, it } from 'vitest';
import { cheapest, normalizeVariants, readOptions } from '../../src/products/variants';

const options = [
  { name: 'Màu sắc', values: [{ name: 'Tím', imageUrl: '/uploads/tim.jpg' }, { name: 'Đỏ' }] },
  { name: 'Độ dày', values: [{ name: '16mm' }, { name: '14mm' }] },
];
const fields = (fn: () => unknown) => {
  try { fn(); return null; } catch (e) { return (e as { details?: Array<{ field: string; messages: string[] }> }).details?.[0]; }
};

describe('biến thể sản phẩm', () => {
  it('chuẩn hóa tên theo nhóm, giữ thứ tự, ảnh trống thành null', () => {
    const r = normalizeVariants(options, [
      { optionValues: ['tím', '16MM'], price: 1_689_655, originalPrice: 5_000_000, sku: ' TIM-16 ' },
      { optionValues: ['Đỏ', '14mm'], price: 1_500_000 },
    ], false);
    expect(r.options[0].values[1]).toEqual({ name: 'Đỏ', imageUrl: null });
    expect(r.variants[0]).toMatchObject({ optionValues: ['Tím', '16mm'], price: 1_689_655n, originalPrice: 5_000_000n, sku: 'TIM-16', sortOrder: 0 });
    expect(cheapest(r.variants)).toEqual({ price: 1_500_000n, originalPrice: null });
  });

  it('không có nhóm thì không có tổ hợp', () => {
    expect(normalizeVariants([], [], false)).toEqual({ options: [], variants: [] });
    expect(fields(() => normalizeVariants([], [{ optionValues: ['Tím'], price: 1 }], false))?.field).toBe('variants');
  });

  it('báo lỗi: combo có nhóm, nhóm trùng, giá trị trùng, thiếu tổ hợp', () => {
    expect(fields(() => normalizeVariants(options, [{ optionValues: ['Tím', '16mm'], price: 1 }], true))?.field).toBe('options');
    expect(fields(() => normalizeVariants([options[0], { ...options[1], name: 'màu sắc ' }], [], false))?.messages[0]).toContain('trùng');
    expect(fields(() => normalizeVariants([{ name: 'Màu', values: [{ name: 'Tím' }, { name: 'tím' }] }], [], false))?.messages[0]).toContain('trùng');
    expect(fields(() => normalizeVariants(options, [], false))?.field).toBe('variants');
  });

  it('báo lỗi tổ hợp: thiếu nhóm, giá trị lạ, trùng tổ hợp, giá gốc thấp hơn giá bán, SKU trùng', () => {
    const bad = (v: Parameters<typeof normalizeVariants>[1]) => fields(() => normalizeVariants(options, v, false))?.messages[0];
    expect(bad([{ optionValues: ['Tím'], price: 1 }])).toContain('đủ 2 nhóm');
    expect(bad([{ optionValues: ['Vàng', '16mm'], price: 1 }])).toContain('không có trong nhóm');
    expect(bad([{ optionValues: ['Tím', '16mm'], price: 1 }, { optionValues: ['tím', '16mm'], price: 2 }])).toContain('trùng');
    expect(bad([{ optionValues: ['Tím', '16mm'], price: 10, originalPrice: 5 }])).toContain('giá gốc');
    expect(bad([{ optionValues: ['Tím', '16mm'], price: 1, sku: 'A' }, { optionValues: ['Đỏ', '16mm'], price: 1, sku: 'a' }])).toContain('SKU');
  });

  it('đọc cột options sai dạng thì coi như không có lựa chọn', () => {
    expect(readOptions(null)).toEqual([]);
    expect(readOptions([{ name: 'Màu', values: [{ name: 'Tím', imageUrl: '' }, 3] }, 'x'])).toEqual([{ name: 'Màu', values: [{ name: 'Tím', imageUrl: null }] }]);
  });
});
