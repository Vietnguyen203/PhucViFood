import { describe, expect, it } from 'vitest';
import { formatArticleDate, parseBody } from './news';

describe('thân bài viết', () => {
  it('tách đoạn, tiêu đề phụ và danh sách', () => {
    const b = parseBody('Đoạn một\nvẫn đoạn một\n\n## Tiêu đề\nĐoạn dưới\n\n- a\n- b\n\nKết');
    expect(b).toEqual([
      { type: 'p', text: 'Đoạn một vẫn đoạn một' },
      { type: 'h2', text: 'Tiêu đề' },
      { type: 'p', text: 'Đoạn dưới' },
      { type: 'ul', items: ['a', 'b'] },
      { type: 'p', text: 'Kết' },
    ]);
  });
  it('chịu được xuống dòng kiểu Windows và dòng trống thừa', () => {
    expect(parseBody('A\r\n\r\n\r\n- x\r\n- y')).toEqual([{ type: 'p', text: 'A' }, { type: 'ul', items: ['x', 'y'] }]);
  });
  it('văn bản rỗng hoặc tiêu đề rỗng không sinh khối', () => {
    expect(parseBody('   \n\n  ')).toEqual([]);
    expect(parseBody('## ')).toEqual([]);
  });
  it('không diễn giải HTML: giữ nguyên thành chữ', () => {
    expect(parseBody('<script>x</script>')).toEqual([{ type: 'p', text: '<script>x</script>' }]);
  });
});

describe('ngày bài viết', () => {
  it('định dạng dd.mm.yyyy theo giờ Việt Nam', () => {
    expect(formatArticleDate('2026-11-29T10:00:00Z')).toBe('29.11.2026');
    expect(formatArticleDate('2026-11-29T18:00:00Z')).toBe('30.11.2026');
  });
  it('thiếu hoặc sai thì để trống', () => {
    expect(formatArticleDate(null)).toBe('');
    expect(formatArticleDate('khong-phai-ngay')).toBe('');
  });
});
