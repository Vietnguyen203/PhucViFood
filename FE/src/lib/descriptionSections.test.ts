import { describe, expect, it } from 'vitest';
import { parseSections, serializeSections } from './descriptionSections';
import { descriptionBlocks } from './productDescription';

describe('parseSections', () => {
  it('mô tả cũ: đoạn mở đầu không tiêu đề, dòng VIẾT HOA và ## mở khối mới', () => {
    expect(parseSections('Miến ngon.\n\nTHÀNH PHẦN\nMiến, gà\n## Hướng dẫn sử dụng\n- Bước 1\n- Bước 2')).toEqual([
      { title: '', body: 'Miến ngon.' },
      { title: 'THÀNH PHẦN', body: 'Miến, gà' },
      { title: 'Hướng dẫn sử dụng', body: '- Bước 1\n- Bước 2' },
    ]);
  });
  it('rỗng thì không có khối; chỉ một câu thì một khối không tiêu đề', () => {
    expect(parseSections('')).toEqual([]);
    expect(parseSections(null)).toEqual([]);
    expect(parseSections('Thùng= 6 hộp')).toEqual([{ title: '', body: 'Thùng= 6 hộp' }]);
  });
  it('giữ dòng trống bên trong nội dung', () => {
    expect(parseSections('## A\nđoạn 1\n\nđoạn 2\n')).toEqual([{ title: 'A', body: 'đoạn 1\n\nđoạn 2' }]);
  });
});

describe('serializeSections', () => {
  it('ghép khối, bỏ khối trống, chuẩn hóa khoảng trắng tiêu đề', () => {
    expect(serializeSections([
      { title: '', body: 'Mở đầu\n' },
      { title: '  Hướng dẫn   sử dụng ', body: 'Bước 1' },
      { title: '', body: '   ' },
      { title: 'Bảo quản', body: '' },
    ])).toBe('Mở đầu\n\n## Hướng dẫn sử dụng\nBước 1\n\n## Bảo quản');
  });
  it('ghép rồi tách lại ra đúng các khối; trang khách hiểu đúng tiêu đề', () => {
    const sections = [{ title: 'Công nghệ sấy thăng hoa', body: 'Giữ hương vị.\n\nTiện lợi.' }, { title: 'Hướng dẫn', body: '- Bước 1\n- Bước 2' }];
    const text = serializeSections(sections);
    expect(parseSections(text)).toEqual(sections);
    expect(descriptionBlocks(text).filter((b) => b.kind === 'heading').map((b) => (b as { text: string }).text)).toEqual(['Công nghệ sấy thăng hoa', 'Hướng dẫn']);
  });
});
