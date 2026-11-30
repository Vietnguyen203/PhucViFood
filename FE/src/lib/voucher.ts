import { api } from './api';

/** Kết quả khách kiểm tra mã giảm giá ở bước thanh toán. */
export interface VoucherCheck { code: string; description: string | null; discountAmount: number }

/** Hỏi máy chủ mã có dùng được cho giá trị sản phẩm này không (sai mã, hết hạn, chưa đủ tối thiểu thì ném ApiError kèm lý do). */
export async function checkVoucher(code: string, subtotal: number, signal?: AbortSignal): Promise<VoucherCheck> {
  return (await api<VoucherCheck>('/public/vouchers/check', { method: 'POST', body: { code: code.trim().toUpperCase(), subtotal }, signal })).data;
}

/** Tổng phải trả: giá sản phẩm trừ giảm giá (không âm) cộng phí giao hàng. Phí giao hàng tính trên giá trước giảm, như máy chủ. */
export function payableTotal(subtotal: number, discount: number, shipping: number): number {
  return Math.max(0, subtotal - Math.max(0, discount)) + shipping;
}

/** Lỗi đặt hàng do mã giảm giá (không phải do hàng hóa): giao diện hiện đúng lý do và bỏ mã đã áp. */
export function isVoucherMessage(message: string): boolean {
  return /^(Mã giảm giá|Đơn hàng cần từ)/.test(message);
}
