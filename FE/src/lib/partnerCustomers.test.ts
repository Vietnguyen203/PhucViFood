import { describe, expect, it } from 'vitest';
import { barHeights, MAX_PROVINCES, provinceRows } from './partnerCustomers';

describe('provinceRows', () => {
  it('giữ nguyên khi ít tỉnh', () => {
    expect(provinceRows([{ province: 'Hà Nội', customers: 3 }])).toEqual([{ province: 'Hà Nội', customers: 3 }]);
  });
  it('gộp phần đuôi thành "Tỉnh khác"', () => {
    const rows = Array.from({ length: 12 }, (_, i) => ({ province: `T${i}`, customers: 20 - i }));
    const out = provinceRows(rows);
    expect(out).toHaveLength(MAX_PROVINCES);
    expect(out.at(-1)).toEqual({ province: 'Tỉnh khác (5)', customers: 13 + 12 + 11 + 10 + 9 });
  });
});

describe('barHeights', () => {
  it('theo tỉ lệ cột cao nhất, cột nhỏ tối thiểu 3%, cột 0 là 0', () => {
    expect(barHeights([0, 1, 100])).toEqual([0, 3, 100]);
    expect(barHeights([0, 0])).toEqual([0, 0]);
  });
});
