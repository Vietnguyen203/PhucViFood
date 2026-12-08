import { describe, expect, it, vi } from 'vitest';
import { ApiError } from './api';
import { importErrorText, importImage, isExternalImage } from './imageImport';

const UP = '/api/public/uploads/0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b.jpg';

describe('isExternalImage', () => {
  it('link http(s) ngoài là ảnh ngoài', () => {
    expect(isExternalImage('https://scontent.fhan2-1.fna.fbcdn.net/v/a.jpg?oe=1')).toBe(true);
    expect(isExternalImage(' http://a.com/x.png ')).toBe(true);
  });
  it('ảnh đã tải lên (tương đối hoặc kèm tên miền), rỗng, sai dạng thì không', () => {
    expect(isExternalImage(UP)).toBe(false);
    expect(isExternalImage(`https://phucvi.hwingroup.com${UP}`)).toBe(false);
    expect(isExternalImage('')).toBe(false);
    expect(isExternalImage('data:image/png;base64,AA')).toBe(false);
  });
});

describe('importImage', () => {
  it('gửi link (đã cắt khoảng trắng) và trả đường dẫn mới', async () => {
    const adm = vi.fn().mockResolvedValue({ data: { url: UP } });
    expect(await importImage(adm, ' https://a.com/x.jpg ')).toBe(UP);
    expect(adm).toHaveBeenCalledWith('/products/images/import', expect.objectContaining({ method: 'POST', body: { url: 'https://a.com/x.jpg' } }));
  });
});

describe('importErrorText', () => {
  it('lấy lý do cụ thể trong details', () => {
    const e = new ApiError(400, 'VALIDATION_FAILED', 'Dữ liệu không hợp lệ', [{ field: 'url', messages: ['Nơi chứa ảnh không cho tải (link có thể đã hết hạn)'] }]);
    expect(importErrorText(e)).toBe('Nơi chứa ảnh không cho tải (link có thể đã hết hạn)');
  });
  it('không có details thì dùng câu lỗi chung', () => {
    expect(importErrorText(new ApiError(500, 'X', 'Hệ thống đang bận'))).toBe('Hệ thống đang bận');
  });
});
