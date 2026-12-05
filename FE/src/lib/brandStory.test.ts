import { describe, expect, it } from 'vitest';
import { DEFAULT_BRAND_STORY, resolveBrandStory } from './brandStory';

const saved = { isVisible: true, eyebrow: null, title: 'Chuyện nhà Phúc Vị', body: 'A\n\nB', imageUrl: null, ctaLabel: null, ctaUrl: null };

describe('câu chuyện thương hiệu', () => {
  it('chưa lưu lần nào thì dùng nội dung mặc định', () => {
    expect(resolveBrandStory({ configured: false })).toBe(DEFAULT_BRAND_STORY);
  });
  it('đã lưu và bật thì dùng bản đã lưu (bỏ cờ configured)', () => {
    expect(resolveBrandStory({ configured: true, ...saved })).toEqual(saved);
  });
  it('admin tắt thì không hiện khối', () => {
    expect(resolveBrandStory({ configured: true, ...saved, isVisible: false })).toBeNull();
  });
  it('mặc định có nút tới trang Giới thiệu, không có ảnh bịa', () => {
    expect(DEFAULT_BRAND_STORY.ctaUrl).toBe('/info/about');
    expect(DEFAULT_BRAND_STORY.imageUrl).toBeNull();
  });
});
