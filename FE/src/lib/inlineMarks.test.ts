import { describe, expect, it } from 'vitest';
import { splitMarks, stripMarks } from './inlineMarks';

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
