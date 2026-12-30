import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { changedPaths, INDEXNOW_KEY, indexNowPayload } from '../../src/seo/indexnow';

describe('IndexNow', () => {
  it('báo trang đã đổi và trang danh sách chứa chúng, không trùng', () => {
    expect(changedPaths({ products: ['bo-kho', 'bo-kho'], articles: ['tet'], landings: ['qua-tet'], categories: ['do-kho'] })).toEqual([
      '/products/bo-kho', '/news/tet', '/landing/qua-tet', '/categories/do-kho', '/products', '/news',
    ]);
    expect(changedPaths({ products: [], articles: [], landings: ['a'], categories: [] })).toEqual(['/landing/a']);
    expect(changedPaths({ products: [], articles: [], landings: [], categories: [] })).toEqual([]);
  });

  it('nội dung gửi đúng chuẩn (host, key, keyLocation ở gốc web, link tuyệt đối)', () => {
    expect(indexNowPayload('https://shop.vn', ['/products/a'])).toEqual({
      host: 'shop.vn', key: INDEXNOW_KEY, keyLocation: `https://shop.vn/${INDEXNOW_KEY}.txt`, urlList: ['https://shop.vn/products/a'],
    });
  });

  it('tệp khóa ở gốc web (FE/public) chứa đúng khóa', () => {
    expect(INDEXNOW_KEY).toMatch(/^[a-f0-9]{32}$/);
    expect(readFileSync(join(__dirname, '../../../../../FE/public', `${INDEXNOW_KEY}.txt`), 'utf8').trim()).toBe(INDEXNOW_KEY);
  });
});
