import { describe, expect, it } from 'vitest';
import { combinations, draftsFromProduct, findVariant, initialSelection, isAvailable, optionImages, optionsProblem, priceRange, rebuildVariants, renameInDrafts, selectionImage, toggle } from './variants';
import type { ProductOption, ProductVariant } from './types';

const options: ProductOption[] = [
  { name: 'Màu sắc', values: [{ name: 'Tím', imageUrl: '/tim.jpg' }, { name: 'Đỏ', imageUrl: null }] },
  { name: 'Độ dày', values: [{ name: '16mm', imageUrl: null }, { name: '14mm', imageUrl: null }] },
];
const v = (id: string, values: string[], price: number): ProductVariant => ({ id, optionValues: values, price, originalPrice: null, discountPercent: 0, sku: null });
const variants = [v('a', ['Tím', '16mm'], 1_689_655), v('b', ['Đỏ', '16mm'], 1_500_000), v('c', ['Đỏ', '14mm'], 1_400_000)];

describe('chọn lựa chọn ở trang sản phẩm', () => {
  it('chọn đủ mới ra tổ hợp; bấm lại thì bỏ chọn', () => {
    let sel = initialSelection(options);
    expect(sel).toEqual([null, null]);
    sel = toggle(sel, 0, 'Tím');
    expect(findVariant(variants, sel)).toBeNull();
    sel = toggle(sel, 1, '16mm');
    expect(findVariant(variants, sel)?.id).toBe('a');
    expect(toggle(sel, 0, 'Tím')).toEqual([null, '16mm']);
  });

  it('làm mờ giá trị không có tổ hợp khớp', () => {
    expect(isAvailable(variants, ['Tím', null], 1, '14mm')).toBe(false);
    expect(isAvailable(variants, ['Đỏ', null], 1, '14mm')).toBe(true);
    expect(isAvailable(variants, [null, '14mm'], 0, 'Tím')).toBe(false);
    expect(isAvailable(variants, [null, null], 0, 'Tím')).toBe(true);
  });

  it('ảnh theo giá trị đã chọn, khoảng giá', () => {
    expect(selectionImage(options, ['Tím', null])).toBe('/tim.jpg');
    expect(selectionImage(options, ['Đỏ', '16mm'])).toBeNull();
    expect(priceRange(variants)).toEqual({ min: 1_400_000, max: 1_689_655 });
  });

  it('nhóm chỉ có một giá trị thì chọn sẵn', () => {
    expect(initialSelection([{ name: 'Loại', values: [{ name: 'Thùng', imageUrl: null }] }])).toEqual(['Thùng']);
  });
});

describe('bảng tổ hợp trong form admin', () => {
  it('sinh đủ tổ hợp, bỏ giá trị trống', () => {
    expect(combinations(options)).toEqual([['Tím', '16mm'], ['Tím', '14mm'], ['Đỏ', '16mm'], ['Đỏ', '14mm']]);
    expect(combinations([{ name: 'Màu', values: [{ name: ' ', imageUrl: null }] }])).toEqual([]);
    expect(combinations([])).toEqual([]);
  });

  it('đổi nhóm vẫn giữ giá và id của tổ hợp cũ', () => {
    const prev = [{ id: 'a', optionValues: ['Tím', '16mm'], price: '1689655', originalPrice: '5000000', sku: 'T16', enabled: true }];
    const next = rebuildVariants(options, prev, '1000000');
    expect(next).toHaveLength(4);
    expect(next[0]).toEqual(prev[0]);
    expect(next[1]).toEqual({ optionValues: ['Tím', '14mm'], price: '1000000', originalPrice: '', sku: '', enabled: true });
  });

  it('thêm nhóm mới thì tổ hợp kế thừa giá của tổ hợp cũ; nhóm đang gõ dở không làm mất bảng', () => {
    const one: ProductOption[] = [options[0]];
    const prev = rebuildVariants(one, [], '1000000').map((d) => (d.optionValues[0] === 'Tím' ? { ...d, price: '1600000' } : d));
    expect(rebuildVariants([...one, { name: 'Độ dày', values: [] }], prev, '1000000')).toEqual(prev);
    const next = rebuildVariants(options, prev, '1000000');
    expect(next.map((d) => d.price)).toEqual(['1600000', '1600000', '1000000', '1000000']);
  });

  it('đổi tên giá trị giữ giá; mở form sửa thì tổ hợp chưa bán để bỏ tick', () => {
    const prev = [{ optionValues: ['Tím', '16mm'], price: '9', originalPrice: '', sku: '', enabled: true }];
    expect(renameInDrafts(prev, 0, 'Tím', 'Tím than')[0].optionValues).toEqual(['Tím than', '16mm']);
    const drafts = draftsFromProduct(options, variants, String);
    expect(drafts.map((d) => [d.optionValues.join('/'), d.enabled, d.price])).toEqual([
      ['Tím/16mm', true, '1689655'], ['Tím/14mm', false, ''], ['Đỏ/16mm', true, '1500000'], ['Đỏ/14mm', true, '1400000'],
    ]);
  });

  it('báo lỗi nhóm thiếu tên, thiếu giá trị, trùng', () => {
    expect(optionsProblem(options)).toBeNull();
    expect(optionsProblem([{ name: '', values: [{ name: 'Tím', imageUrl: null }] }])).toMatch(/chưa đặt tên/);
    expect(optionsProblem([{ name: 'Màu', values: [] }])).toMatch(/ít nhất một/);
    expect(optionsProblem([{ name: 'Màu', values: [{ name: 'Tím', imageUrl: null }, { name: 'tím ', imageUrl: null }] }])).toMatch(/trùng/);
    expect(optionsProblem([{ name: '', values: [] }])).toBeNull();
  });
});

describe('ảnh phân loại gắn vào bộ ảnh', () => {
  it('lấy ảnh mọi giá trị theo thứ tự, bỏ rỗng và trùng', () => {
    expect(optionImages([
      { name: 'Màu', values: [{ name: 'Tím', imageUrl: '/a.jpg' }, { name: 'Đỏ', imageUrl: null }, { name: 'Xanh', imageUrl: ' ' }] },
      { name: 'Cỡ', values: [{ name: 'S', imageUrl: '/b.jpg' }, { name: 'M', imageUrl: '/a.jpg' }] },
    ])).toEqual(['/a.jpg', '/b.jpg']);
    expect(optionImages([])).toEqual([]);
  });
});
