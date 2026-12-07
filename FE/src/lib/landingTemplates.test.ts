import { describe, expect, it } from 'vitest';
import { LANDING_TEMPLATES, placeholderBlocks } from './landingTemplates';

describe('LANDING_TEMPLATES', () => {
  it('mã mẫu không trùng, trang trống luôn ở cuối', () => {
    const keys = LANDING_TEMPLATES.map((t) => t.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.at(-1)).toBe('blank');
  });

  it('mỗi mẫu sự kiện: mở đầu bằng khối đầu trang, có khối sản phẩm để trống và còn đoạn chữ mẫu phải sửa', () => {
    for (const t of LANDING_TEMPLATES.filter((x) => x.key !== 'blank')) {
      expect(t.blocks[0].type, t.key).toBe('hero');
      expect(t.blocks.some((b) => b.type === 'products' && (b.productSlugs ?? []).length === 0), t.key).toBe(true);
      expect(placeholderBlocks(t.blocks).length, t.key).toBeGreaterThan(0);
      expect(t.title && t.seoDescription, t.key).toBeTruthy();
    }
  });

  it('có các mẫu theo sự kiện trong năm', () => {
    expect(LANDING_TEMPLATES.map((t) => t.key)).toEqual(expect.arrayContaining(['tet', 'valentine', 'women-day', 'mid-autumn', 'vn-women-day', 'teachers-day', 'noel', 'sale']));
  });
});
