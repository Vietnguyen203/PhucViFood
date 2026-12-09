import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { InfoPageDto, isInfoPageSlug } from '../../src/site-contents/dto';

const fields = async (raw: Record<string, unknown>) => (await validate(plainToInstance(InfoPageDto, raw))).map((e) => e.property).sort();

describe('trang thông tin', () => {
  it('cần tiêu đề và nội dung, không quá dài', async () => {
    expect(await fields({ title: 'Giới thiệu', body: '## Cam kết\n- Đóng gói kỹ' })).toEqual([]);
    expect(await fields({ title: '  ', body: '' })).toEqual(['body', 'title']);
    expect(await fields({ title: 'x'.repeat(121), body: 'x'.repeat(20001) })).toEqual(['body', 'title']);
  });
  it('chỉ nhận đúng 5 trang', () => {
    expect(['about', 'contact', 'shipping', 'returns', 'payment'].every(isInfoPageSlug)).toBe(true);
    expect(isInfoPageSlug('home.brand_story')).toBe(false);
    expect(isInfoPageSlug('__proto__')).toBe(false);
  });
});
