import { describe, expect, it } from 'vitest';
import { absolutizeUploads, apiOrigin, relativizeUploads } from './api';

const O = 'https://api.phucvi.vn';

describe('ảnh tải lên khi giao diện và API khác nguồn', () => {
  it('nguồn API: địa chỉ đầy đủ thì có, /api cùng nguồn thì không', () => {
    expect(apiOrigin('https://api.phucvi.vn/api')).toBe(O);
    expect(apiOrigin('/api')).toBeNull();
  });
  it('đổi đường dẫn ảnh tương đối thành đầy đủ ở mọi cấp, giữ nguyên dữ liệu khác', () => {
    const data = { imageUrl: '/api/public/uploads/a.webp', items: [{ thumb: '/api/public/uploads/b.jpg', name: '/api/khac' }], n: 1, x: null, link: 'https://cdn.x/y.png' };
    expect(absolutizeUploads(data, O)).toEqual({ imageUrl: `${O}/api/public/uploads/a.webp`, items: [{ thumb: `${O}/api/public/uploads/b.jpg`, name: '/api/khac' }], n: 1, x: null, link: 'https://cdn.x/y.png' });
  });
  it('gửi lên thì đổi ngược về tương đối (database luôn lưu tương đối)', () => {
    const body = { imageUrl: `${O}/api/public/uploads/a.webp`, other: 'https://cdn.x/y.png' };
    expect(relativizeUploads(body, O)).toEqual({ imageUrl: '/api/public/uploads/a.webp', other: 'https://cdn.x/y.png' });
    expect(relativizeUploads(absolutizeUploads({ u: '/api/public/uploads/z.png' }, O), O)).toEqual({ u: '/api/public/uploads/z.png' });
  });
});
