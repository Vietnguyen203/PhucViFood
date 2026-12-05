import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { BrandStoryDto } from '../../src/site-contents/dto';
import { toBrandStory } from '../../src/site-contents/site-contents.module';

const check = async (raw: Record<string, unknown>) => {
  const dto = plainToInstance(BrandStoryDto, raw);
  const errors = await validate(dto);
  return { dto, fields: errors.map((e) => e.property) };
};
const base = { isVisible: true, title: 'Câu chuyện Phúc Vị', body: 'Đoạn một.\n\nĐoạn hai.' };

describe('BrandStoryDto', () => {
  it('hợp lệ tối thiểu; trường rỗng thành null', async () => {
    const { dto, fields } = await check({ ...base, eyebrow: '  ', imageUrl: '', ctaLabel: '', ctaUrl: '' });
    expect(fields).toEqual([]);
    expect(toBrandStory(dto)).toEqual({ ...base, eyebrow: null, imageUrl: null, ctaLabel: null, ctaUrl: null });
  });
  it('thiếu tiêu đề/nội dung, quá dài, isVisible sai kiểu thì lỗi', async () => {
    expect((await check({ isVisible: 'yes', title: ' ', body: 'x'.repeat(1501) })).fields.sort()).toEqual(['body', 'isVisible', 'title']);
  });
  it('nút cần đủ chữ và đường dẫn; đường dẫn phải an toàn', async () => {
    expect((await check({ ...base, ctaLabel: 'Tìm hiểu thêm' })).fields).toEqual(['ctaUrl']);
    expect((await check({ ...base, ctaUrl: '/info/about' })).fields).toEqual(['ctaLabel']);
    expect((await check({ ...base, ctaLabel: 'Xem', ctaUrl: 'javascript:alert(1)' })).fields).toEqual(['ctaUrl']);
    expect((await check({ ...base, ctaLabel: 'Xem', ctaUrl: '/info/about' })).fields).toEqual([]);
  });
  it('ảnh phải là link http(s) hoặc ảnh đã tải lên', async () => {
    expect((await check({ ...base, imageUrl: 'data:image/png;base64,xx' })).fields).toEqual(['imageUrl']);
    expect((await check({ ...base, imageUrl: 'https://example.com/a.jpg' })).fields).toEqual([]);
  });
});
