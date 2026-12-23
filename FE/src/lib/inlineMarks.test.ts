import { describe, expect, it } from 'vitest';
import { splitMarks, splitSizes, stripMarks, wrapSize } from './inlineMarks';

describe('kiểu chữ trong dòng', () => {
  it('đậm, nghiêng, gạch chân', () => {
    expect(splitMarks('Giao **nhanh**, *tận tâm* và __đúng hẹn__.')).toEqual([
      { text: 'Giao ', mark: null },
      { text: 'nhanh', mark: 'bold' },
      { text: ', ', mark: null },
      { text: 'tận tâm', mark: 'italic' },
      { text: ' và ', mark: null },
      { text: 'đúng hẹn', mark: 'underline' },
      { text: '.', mark: null },
    ]);
  });
  it('ký hiệu lẻ, có dấu cách bên trong hoặc dính chữ số thì giữ nguyên', () => {
    for (const plain of ['giá 2**3', '5*3*2', 'a__b__c', '* không phải nghiêng *', 'ten_file_moi', '** **', '*']) {
      expect(splitMarks(plain)).toEqual([{ text: plain, mark: null }]);
    }
  });
  it('không chèn HTML', () => {
    expect(splitMarks('<b>x</b> *<i>y</i>*')).toEqual([{ text: '<b>x</b> ', mark: null }, { text: '<i>y</i>', mark: 'italic' }]);
  });
  it('bỏ ký hiệu khi cần chữ trơn', () => {
    expect(stripMarks('**THÀNH PHẦN** *mới* __nay__')).toBe('THÀNH PHẦN mới nay');
  });
});

describe('cỡ chữ', () => {
  it('tách [nhỏ] [to] [rất to]; thẻ lẻ hoặc không khớp cặp giữ nguyên như chữ', () => {
    expect(splitSizes('Mua [to]ngay[/to] nhé [rất to]Tết[/rất to] [nhỏ]ghi chú[/nhỏ]')).toEqual([
      { text: 'Mua ', size: null }, { text: 'ngay', size: 'large' }, { text: ' nhé ', size: null },
      { text: 'Tết', size: 'xlarge' }, { text: ' ', size: null }, { text: 'ghi chú', size: 'small' },
    ]);
    expect(splitSizes('[to]lẻ')).toEqual([{ text: '[to]lẻ', size: null }]);
    expect(splitSizes('[to]sai[/nhỏ]')).toEqual([{ text: '[to]sai[/nhỏ]', size: null }]);
  });

  it('chữ trơn bỏ cả thẻ cỡ chữ lẫn ký hiệu đậm bên trong', () => {
    expect(stripMarks('Giá [to]**199k**[/to]')).toBe('Giá 199k');
  });

  it('nút Cỡ chữ bọc chữ đang chọn, chưa chọn thì chèn cặp thẻ ở con trỏ', () => {
    expect(wrapSize('Ưu đãi lớn', 0, 6, 'large')).toEqual({ text: '[to]Ưu đãi[/to] lớn', start: 4, end: 10 });
    expect(wrapSize('ab', 1, 1, 'small')).toEqual({ text: 'a[nhỏ][/nhỏ]b', start: 6, end: 6 });
  });
});
