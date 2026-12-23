import { describe, expect, it } from 'vitest';
import { DEFAULT_INFO_PAGES, INFO_PAGES, imageMarkdown, insertBlock, parseInline, parseRichText, safeHref, safeImageSrc } from './infoPages';

describe('định dạng thân trang thông tin', () => {
  it('tiêu đề, đoạn, gạch đầu dòng, danh sách số', () => {
    const blocks = parseRichText('Mở đầu\ndòng hai\n\n## Cam kết\n- Một\n- Hai\n1. Bước một\n2. Bước hai\nKết');
    expect(blocks.map((b) => b.type)).toEqual(['paragraph', 'heading', 'list', 'list', 'paragraph']);
    expect(blocks[0]).toEqual({ type: 'paragraph', lines: [[{ type: 'text', text: 'Mở đầu' }], [{ type: 'text', text: 'dòng hai' }]] });
    expect(blocks[2]).toMatchObject({ ordered: false, items: [[{ text: 'Một' }], [{ text: 'Hai' }]] });
    expect(blocks[3]).toMatchObject({ ordered: true });
  });

  it('"### " là tiêu đề phụ, "## " là tiêu đề thường', () => {
    const [h2, h3] = parseRichText('## Cam kết\n### Giao hàng');
    expect(h2).toEqual({ type: 'heading', content: [{ type: 'text', text: 'Cam kết' }] });
    expect(h3).toEqual({ type: 'heading', content: [{ type: 'text', text: 'Giao hàng' }], sub: true });
  });

  it('chữ đậm và link; link nguy hiểm chỉ giữ chữ', () => {
    expect(parseInline('**Email:** [gửi](mailto:a@b.vn) và [xem](/orders)')).toEqual([
      { type: 'bold', text: 'Email:' }, { type: 'text', text: ' ' }, { type: 'link', text: 'gửi', href: 'mailto:a@b.vn' },
      { type: 'text', text: ' và ' }, { type: 'link', text: 'xem', href: '/orders' },
    ]);
    expect(parseInline('[bấm](javascript:alert(1))')[0]).toEqual({ type: 'text', text: 'bấm' });
    expect(safeHref('//evil.com')).toBeNull();
    expect(safeHref('tel:0868 506 166')).toBe('tel:0868506166');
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

describe('ảnh trong nội dung', () => {
  it('chữ - ảnh - chữ: ảnh đứng riêng giữa hai đoạn, có hoặc không chú thích', () => {
    const blocks = parseRichText('Đoạn đầu\n![Gian hàng Phúc Vị](https://cdn.x/a.jpg)\nĐoạn sau\n\n![](/uploads/b.webp)');
    expect(blocks).toEqual([
      { type: 'paragraph', lines: [[{ type: 'text', text: 'Đoạn đầu' }]] },
      { type: 'image', src: 'https://cdn.x/a.jpg', caption: 'Gian hàng Phúc Vị' },
      { type: 'paragraph', lines: [[{ type: 'text', text: 'Đoạn sau' }]] },
      { type: 'image', src: '/uploads/b.webp', caption: '' },
    ]);
  });
  it('đường dẫn ảnh không an toàn thì giữ nguyên là chữ, không thành ảnh', () => {
    for (const bad of ['javascript:alert(1)', 'data:image/png;base64,xx', '//evil.com/a.png']) {
      expect(safeImageSrc(bad)).toBeNull();
      expect(parseRichText(`![x](${bad})`)[0].type).toBe('paragraph');
    }
  });
  it('dòng ảnh từ nút Chèn ảnh: bỏ ngoặc vuông trong chú thích', () => {
    expect(imageMarkdown(' /uploads/a.jpg ', 'Ảnh [mới]')).toBe('![Ảnh  mới](/uploads/a.jpg)');
    expect(imageMarkdown('/a.jpg')).toBe('![](/a.jpg)');
  });
  it('chèn vào chỗ con trỏ, tự thêm dòng trống để ảnh đứng riêng', () => {
    const img = '![](/a.jpg)';
    expect(insertBlock('', 0, 0, img)).toEqual({ text: img, cursor: img.length });
    expect(insertBlock('Đoạn một', 8, 8, img).text).toBe(`Đoạn một\n\n${img}`);
    const mid = insertBlock('Đoạn một\n\nĐoạn hai', 9, 9, img); // con trỏ ở dòng trống giữa hai đoạn
    expect(mid.text).toBe(`Đoạn một\n\n${img}\n\nĐoạn hai`);
    expect(mid.text.slice(0, mid.cursor).endsWith(img)).toBe(true);
    expect(insertBlock('AB', 1, 1, img).text).toBe(`A\n\n${img}\n\nB`); // giữa một dòng thì tách đôi
  });
});

describe('kiểu chữ trong dòng của trang thông tin', () => {
  it('đậm, nghiêng, gạch chân cạnh link', () => {
    expect(parseInline('*Gọi* [**ngay**](tel:0868506166) để được __giao sớm__')).toEqual([
      { type: 'italic', text: 'Gọi' },
      { type: 'text', text: ' ' },
      { type: 'link', text: '**ngay**', href: 'tel:0868506166' },
      { type: 'text', text: ' để được ' },
      { type: 'underline', text: 'giao sớm' },
    ]);
  });
});

describe('cỡ chữ trong nội dung', () => {
  it('phần trong thẻ cỡ chữ mang size, vẫn đọc đậm và link bên trong', () => {
    expect(parseInline('Gọi [to]**ngay** [đây](/info/contact)[/to]!')).toEqual([
      { type: 'text', text: 'Gọi ' },
      { type: 'bold', text: 'ngay', size: 'large' },
      { type: 'text', text: ' ', size: 'large' },
      { type: 'link', text: 'đây', href: '/info/contact', size: 'large' },
      { type: 'text', text: '!' },
    ]);
  });
});
