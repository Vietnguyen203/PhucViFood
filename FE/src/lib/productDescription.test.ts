import { describe, expect, it } from 'vitest';
import { descriptionBlocks, inlineParts, isHeadingLine, plainDescription, splitLabel } from './productDescription';

describe('isHeadingLine', () => {
  it('dòng viết hoa ngắn là tiêu đề', () => {
    expect(isHeadingLine('THÀNH PHẦN')).toBe(true);
    expect(isHeadingLine('ĐẶC ĐIỂM VÀ HƯƠNG VỊ')).toBe(true);
    expect(isHeadingLine('HƯỚNG DẪN SỬ DỤNG')).toBe(true);
  });
  it('câu thường, số, câu kết thúc bằng dấu chấm không phải tiêu đề', () => {
    expect(isHeadingLine('Muối hạt sạch, Bột ngọt.')).toBe(false);
    expect(isHeadingLine('Thùng= 6 hộp')).toBe(false);
    expect(isHeadingLine('100G')).toBe(false);
    expect(isHeadingLine('MUỐI HẠT SẠCH, BỘT NGỌT.')).toBe(false);
    expect(isHeadingLine('')).toBe(false);
  });
});

describe('splitLabel', () => {
  it('tách nhãn ngắn trước dấu hai chấm', () => {
    expect(splitLabel('Hương vị: Cay thơm vừa đủ')).toEqual({ label: 'Hương vị', text: 'Cay thơm vừa đủ' });
  });
  it('giữ nguyên khi không có nhãn hợp lệ', () => {
    expect(splitLabel('Mở nắp, lấy lượng vừa đủ')).toEqual({ label: null, text: 'Mở nắp, lấy lượng vừa đủ' });
    expect(splitLabel('Giao lúc 10:30 sáng')).toEqual({ label: null, text: 'Giao lúc 10:30 sáng' });
    expect(splitLabel('Ghi chú:')).toEqual({ label: null, text: 'Ghi chú:' });
  });
});

describe('descriptionBlocks', () => {
  it('chia đoạn theo dòng trống, tách tiêu đề, giữ đủ chữ', () => {
    const raw = 'Muối Xuyên Tiêu ngon.\r\n\r\nĐẶC ĐIỂM\nHương vị: Cay\nQuy cách: Lọ 100g\nTHÀNH PHẦN\nMuối, tiêu.';
    expect(descriptionBlocks(raw)).toEqual([
      { kind: 'para', lines: [{ label: null, text: 'Muối Xuyên Tiêu ngon.' }] },
      { kind: 'heading', text: 'ĐẶC ĐIỂM' },
      { kind: 'para', lines: [{ label: 'Hương vị', text: 'Cay' }, { label: 'Quy cách', text: 'Lọ 100g' }] },
      { kind: 'heading', text: 'THÀNH PHẦN' },
      { kind: 'para', lines: [{ label: null, text: 'Muối, tiêu.' }] },
    ]);
  });
  it('mô tả rỗng thì không có khối', () => {
    expect(descriptionBlocks('  \n ')).toEqual([]);
  });
});

describe('đánh dấu của admin', () => {
  it('## là tiêu đề, - và • là gạch đầu dòng, đoạn thường xen giữa', () => {
    const raw = '## Cách dùng\n- Ngâm miến 3 phút\n• Cho **gói súp** vào\nChúc ngon miệng';
    expect(descriptionBlocks(raw)).toEqual([
      { kind: 'heading', text: 'Cách dùng' },
      { kind: 'list', items: [{ label: null, text: 'Ngâm miến 3 phút' }, { label: null, text: 'Cho **gói súp** vào' }] },
      { kind: 'para', lines: [{ label: null, text: 'Chúc ngon miệng' }] },
    ]);
  });
  it('dòng viết hoa bọc ** vẫn là tiêu đề, bỏ dấu **', () => {
    expect(descriptionBlocks('**THÀNH PHẦN**')).toEqual([{ kind: 'heading', text: 'THÀNH PHẦN' }]);
  });
  it('số âm hay dấu gạch không có khoảng trắng không phải gạch đầu dòng', () => {
    expect(descriptionBlocks('-5 độ C')[0].kind).toBe('para');
  });
  it('inlineParts tách chữ đậm, ** lẻ giữ nguyên', () => {
    expect(inlineParts('Thùng **6 hộp** loại **ngon**')).toEqual([
      { text: 'Thùng ', bold: false }, { text: '6 hộp', bold: true }, { text: ' loại ', bold: false }, { text: 'ngon', bold: true },
    ]);
    expect(inlineParts('giá 2**3')).toEqual([{ text: 'giá 2**3', bold: false }]);
    expect(inlineParts('<b>x</b>')).toEqual([{ text: '<b>x</b>', bold: false }]);
  });
  it('plainDescription bỏ ký hiệu', () => {
    expect(plainDescription('## Cách dùng\n- Ngâm **3 phút**')).toBe('Cách dùng\nNgâm 3 phút');
    expect(plainDescription(null)).toBe('');
  });
});

describe('cỡ chữ trong mô tả', () => {
  it('inlineParts gắn size cho phần trong thẻ', () => {
    expect(inlineParts('Vị [rất to]*cay*[/rất to]')).toEqual([
      { text: 'Vị ', bold: false },
      { text: 'cay', bold: false, italic: true, size: 'xlarge' },
    ]);
  });
});
