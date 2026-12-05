import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { flattenValidationErrors } from '@phucvi/shared-library/api';
import { SideRailsDto } from '../../src/site-contents/dto';
import { toSideRails } from '../../src/site-contents/site-contents.module';

const rail = { isVisible: true, title: 'Chăm sóc khách hàng', body: 'Gọi ngay', ctaLabel: '097 265 82 93', ctaUrl: 'tel:0972658293', links: [{ label: 'Tra cứu đơn', url: '/orders' }] };
const check = async (raw: Record<string, unknown>) => {
  const dto = plainToInstance(SideRailsDto, raw);
  return { dto, fields: flattenValidationErrors(await validate(dto)).map((e) => e.field).sort() };
};

describe('SideRailsDto', () => {
  it('hợp lệ: nút gọi điện tel:, link trong cửa hàng; trường trống thành null, links mặc định []', async () => {
    const { dto, fields } = await check({ left: rail, right: { isVisible: false, title: 'CTV', body: ' ', imageUrl: '', ctaLabel: '', ctaUrl: '' } });
    expect(fields).toEqual([]);
    expect(toSideRails(dto)).toEqual({
      left: { ...rail, imageUrl: null },
      right: { isVisible: false, title: 'CTV', body: null, imageUrl: null, ctaLabel: null, ctaUrl: null, links: [] },
    });
  });
  it('lỗi báo đúng đường dẫn: thiếu dải, thiếu tiêu đề, nút thiếu nửa, link nguy hiểm, quá 6 link', async () => {
    expect((await check({ left: rail })).fields).toEqual(['right']);
    const bad = await check({
      left: { ...rail, title: ' ', ctaUrl: null },
      right: { ...rail, links: [{ label: 'x', url: 'javascript:alert(1)' }, { label: '', url: '/a' }] },
    });
    expect(bad.fields).toEqual(['left.ctaUrl', 'left.title', 'right.links.0.url', 'right.links.1.label']);
    const many = await check({ left: rail, right: { ...rail, links: Array.from({ length: 7 }, () => ({ label: 'a', url: '/a' })) } });
    expect(many.fields).toEqual(['right.links']);
    expect((await check({ left: { ...rail, ctaUrl: 'tel:abc' }, right: rail })).fields).toEqual(['left.ctaUrl']);
  });
});
