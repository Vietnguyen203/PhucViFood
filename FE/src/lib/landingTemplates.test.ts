import { describe, expect, it } from 'vitest';
import { isLandingTheme } from './landing';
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

  it('mỗi mẫu có chủ đề màu hợp lệ; Tết, Trung thu, Noel dùng màu riêng, ảnh tràn, thư ngỏ và tặng ai', () => {
    for (const t of LANDING_TEMPLATES) expect(isLandingTheme(t.theme), t.key).toBe(true);
    const themeOf = (k: string) => LANDING_TEMPLATES.find((t) => t.key === k);
    expect([themeOf('tet')?.theme, themeOf('mid-autumn')?.theme, themeOf('noel')?.theme, themeOf('valentine')?.theme]).toEqual(['TET', 'MID_AUTUMN', 'NOEL', 'VALENTINE']);
    for (const k of ['tet', 'mid-autumn', 'noel']) {
      const b = themeOf(k)!.blocks;
      expect(b[0], k).toMatchObject({ type: 'hero', layout: 'cover' });
      expect(b.some((x) => x.type === 'letter'), k).toBe(true);
      expect(b.some((x) => x.type === 'audience'), k).toBe(true);
    }
  });
});
