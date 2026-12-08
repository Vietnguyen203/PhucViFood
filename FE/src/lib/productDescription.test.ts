import { describe, expect, it } from 'vitest';
import { descriptionBlocks, isHeadingLine, splitLabel } from './productDescription';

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
