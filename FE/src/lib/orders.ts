import { api } from './api';
import { customerAuth } from './customerAuth';
import type { PlaceOrderPayload } from './checkout';
import type { PublicOrder } from './types';

/** Khóa chống đặt trùng khi bấm đúp hoặc mạng chập chờn thử lại: cùng khóa thì backend trả lại đúng đơn cũ. Gồm 8-100 ký tự chữ, số, . _ - */
export function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `k-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export async function placeOrder(payload: PlaceOrderPayload, idempotencyKey: string, signal?: AbortSignal): Promise<PublicOrder> {
  // Khách phải đăng nhập (trang thanh toán bắt đăng nhập): gửi kèm token để đơn gắn với tài khoản, xem và theo dõi ở trang tài khoản.
  const token = (await customerAuth.freshAccessToken()) ?? undefined;
  return (await api<PublicOrder>('/public/orders', { method: 'POST', body: payload, headers: { 'idempotency-key': idempotencyKey }, token, signal })).data;
}

// Đơn của chính khách đã đăng nhập (mã đơn của người khác: 404). Không còn tra cứu bằng mã đơn + SĐT.
const myOrder = (code: string) => `/my-orders/${encodeURIComponent(code.trim().toUpperCase())}`;

export async function fetchMyOrder(code: string, signal?: AbortSignal): Promise<PublicOrder> {
  return (await customerAuth.authed<PublicOrder>(myOrder(code), { signal })).data;
}

export async function cancelOrder(code: string, reason?: string): Promise<PublicOrder> {
  return (await customerAuth.authed<PublicOrder>(`${myOrder(code)}/cancel`, { method: 'POST', body: reason?.trim() ? { reason: reason.trim() } : {} })).data;
}

export async function confirmReceived(code: string): Promise<PublicOrder> {
  return (await customerAuth.authed<PublicOrder>(`${myOrder(code)}/confirm-received`, { method: 'POST' })).data;
}

/** Cách thanh toán cửa hàng đang bật: VNPay (có cấu hình ở máy chủ), chuyển khoản (admin bật trong cấu hình bán hàng). */
export async function fetchPaymentOptions(signal?: AbortSignal): Promise<{ vnpay: boolean; bankTransfer: boolean }> {
  return (await api<{ vnpay: boolean; bankTransfer?: boolean }>('/public/payments/options', { signal })).data as { vnpay: boolean; bankTransfer: boolean };
}

/** Khách thanh toán (lại) đơn VNPay chưa trả: lấy link sang cổng thanh toán. */
export async function requestPayUrl(code: string): Promise<string> {
  return (await customerAuth.authed<{ url: string }>(`${myOrder(code)}/pay-url`, { method: 'POST' })).data.url;
}

export interface VnpayResult { success: boolean; valid: boolean; orderCode: string | null; message: string }

/** Trang kết quả gửi nguyên query VNPay đưa về để máy chủ kiểm tra chữ ký và ghi nhận thanh toán. */
export async function confirmVnpay(search: string, signal?: AbortSignal): Promise<VnpayResult> {
  return (await api<VnpayResult>(`/public/payments/vnpay/return${search.startsWith('?') ? search : `?${search}`}`, { signal })).data;
}

