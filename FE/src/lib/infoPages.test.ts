import { describe, expect, it } from 'vitest';
import { DEFAULT_INFO_PAGES, INFO_PAGES, parseInline, parseRichText, safeHref } from './infoPages';

describe('định dạng thân trang thông tin', () => {
  it('tiêu đề, đoạn, gạch đầu dòng, danh sách số', () => {
    const blocks = parseRichText('Mở đầu\ndòng hai\n\n## Cam kết\n- Một\n- Hai\n1. Bước một\n2. Bước hai\nKết');
    expect(blocks.map((b) => b.type)).toEqual(['paragraph', 'heading', 'list', 'list', 'paragraph']);
    expect(blocks[0]).toEqual({ type: 'paragraph', lines: [[{ type: 'text', text: 'Mở đầu' }], [{ type: 'text', text: 'dòng hai' }]] });
    expect(blocks[2]).toMatchObject({ ordered: false, items: [[{ text: 'Một' }], [{ text: 'Hai' }]] });
    expect(blocks[3]).toMatchObject({ ordered: true });
  });

  it('chữ đậm và link; link nguy hiểm chỉ giữ chữ', () => {
    expect(parseInline('**Email:** [gửi](mailto:a@b.vn) và [xem](/orders)')).toEqual([
      { type: 'bold', text: 'Email:' }, { type: 'text', text: ' ' }, { type: 'link', text: 'gửi', href: 'mailto:a@b.vn' },
      { type: 'text', text: ' và ' }, { type: 'link', text: 'xem', href: '/orders' },
    ]);
    expect(parseInline('[bấm](javascript:alert(1))')[0]).toEqual({ type: 'text', text: 'bấm' });
    expect(safeHref('//evil.com')).toBeNull();
    expect(safeHref('tel:097 265 82 93')).toBe('tel:0972658293');
  });

  it('đủ nội dung mặc định cho 5 trang, đọc được', () => {
    for (const p of INFO_PAGES) {
      const d = DEFAULT_INFO_PAGES[p.slug];
      expect(d.title.length).toBeGreaterThan(0);
      expect(parseRichText(d.body).length).toBeGreaterThan(0);
    }
    expect(parseRichText(DEFAULT_INFO_PAGES.about.body).filter((b) => b.type === 'heading')).toHaveLength(2);
  });
});
