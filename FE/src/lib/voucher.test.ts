import { describe, expect, it } from 'vitest';
import { isVoucherMessage, payableTotal } from './voucher';

describe('tổng phải trả', () => {
  it('trừ giảm giá rồi cộng phí giao hàng', () => {
    expect(payableTotal(200_000, 20_000, 30_000)).toBe(210_000);
    expect(payableTotal(200_000, 0, 0)).toBe(200_000);
  });
  it('giảm không vượt giá sản phẩm và không âm', () => {
    expect(payableTotal(50_000, 80_000, 30_000)).toBe(30_000);
    expect(payableTotal(50_000, -5, 0)).toBe(50_000);
  });
});

describe('lỗi do mã giảm giá', () => {
  it('nhận ra các thông báo của máy chủ', () => {
    for (const m of ['Mã giảm giá không đúng', 'Mã giảm giá đã hết hạn', 'Đơn hàng cần từ 300.000đ để dùng mã này']) expect(isVoucherMessage(m)).toBe(true);
  });
  it('không nhầm với lỗi hàng hóa', () => {
    for (const m of ['Sản phẩm không đủ hàng', 'Không giữ được hàng', '']) expect(isVoucherMessage(m)).toBe(false);
  });
});
