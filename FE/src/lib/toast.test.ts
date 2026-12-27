import { describe, expect, it } from 'vitest';
import { onToast, showToast } from './toast';

describe('toast', () => {
  it('gửi thông báo tới người nghe, mỗi thông báo một mã mới; bỏ nghe thì thôi nhận', () => {
    const got: { id: number; text: string }[] = [];
    const off = onToast((t) => got.push(t));
    showToast('Đã lưu vào yêu thích');
    showToast('Đã sao chép link sản phẩm');
    off();
    showToast('không nhận');
    expect(got.map((t) => t.text)).toEqual(['Đã lưu vào yêu thích', 'Đã sao chép link sản phẩm']);
    expect(got[1].id).toBeGreaterThan(got[0].id);
  });
});
