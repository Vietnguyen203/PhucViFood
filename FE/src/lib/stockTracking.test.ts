import { describe, expect, it } from 'vitest';
import { canBuy } from './stockTracking';

describe('canBuy', () => {
  it('tắt quản lý tồn kho thì luôn mua được', () => {
    expect(canBuy(false, false)).toBe(true);
  });
  it('đang bật thì theo còn/hết hàng', () => {
    expect(canBuy(false, true)).toBe(false);
    expect(canBuy(true, true)).toBe(true);
  });
  it('chưa biết thì không chặn (máy chủ kiểm tra khi đặt)', () => {
    expect(canBuy(false, null)).toBe(true);
  });
});
