import type { PaymentStatus, PublicOrder } from './types';

/** Nhãn trạng thái thanh toán: "chưa trả" của đơn VNPay là chờ thanh toán online, của chuyển khoản là chờ chuyển khoản. */
export function paymentStatusLabel(order: Pick<PublicOrder, 'paymentMethod' | 'paymentStatus'>): string {
  const labels: Record<PaymentStatus, string> = { PENDING: 'Thanh toán khi nhận hàng', UNPAID: 'Chờ chuyển khoản', PAID: 'Đã thanh toán', REFUNDED: 'Đã hoàn tiền' };
  return order.paymentStatus === 'UNPAID' && order.paymentMethod === 'VNPAY' ? 'Chờ thanh toán online' : labels[order.paymentStatus];
}

/** Đưa khách sang cổng thanh toán (rời trang, quay lại qua trang kết quả). Chỉ nhận link https của VNPay/sandbox hoặc cùng nguồn. */
export function isPaymentGatewayUrl(url: string): boolean {
  try {
    const u = new URL(url, 'https://localhost.invalid');
    return u.protocol === 'https:' && /(^|\.)vnpayment\.vn$/.test(u.hostname);
  } catch {
    return false;
  }
}

/** Mã phản hồi ở trang kết quả: lấy đúng chuỗi query VNPay đưa về (giữ nguyên để backend kiểm tra chữ ký). */
export function hasVnpayParams(search: string): boolean {
  return new URLSearchParams(search).has('vnp_SecureHash');
}

/**
 * Ảnh mã VietQR (dịch vụ ảnh QR của SePay) điền sẵn tài khoản, số tiền và nội dung. Nội dung bỏ dấu gạch (một số ngân hàng
 * không nhận ký tự đặc biệt trong QR); backend vẫn nhận ra mã đơn có hoặc không có gạch. `bank` là tên ngân hàng admin cấu hình
 * (vd Vietcombank, MBBank, ACB), cần đúng tên viết tắt trong danh sách ngân hàng của SePay.
 */
export function transferQrUrl(t: { bankName: string; accountNo: string; amount: number; content: string }): string {
  const q = new URLSearchParams({ acc: t.accountNo.replace(/\s/g, ''), bank: t.bankName.trim(), amount: String(t.amount), des: t.content.replace(/[^A-Za-z0-9]/g, ''), template: 'compact' });
  return `https://qr.sepay.vn/img?${q.toString()}`;
}
