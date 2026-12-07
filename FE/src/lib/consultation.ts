import { api } from './api';
import { normalizeVnPhone } from './checkout';

/** Trạng thái yêu cầu tư vấn (khớp ConsultationStatusCode ở backend). */
export const CONSULTATION_STATUS_LABEL: Record<string, string> = { NEW: 'Chờ gọi', CONTACTED: 'Đã liên hệ', SPAM: 'Số rác' };

export interface Consultation {
  id: string; phone: string; note: string | null; sourcePath: string | null; status: string;
  adminNote: string | null; handledBy: string | null; handledAt: string | null; createdAt: string;
}

/** +84912345678 → 0912 345 678 (dễ đọc khi gọi). Giá trị lạ giữ nguyên. */
export function formatPhone(e164: string): string {
  const m = /^\+84(\d{3})(\d{3})(\d{3})$/.exec(e164);
  return m ? `0${m[1]} ${m[2]} ${m[3]}` : e164;
}

/** Kiểm tra SĐT ở trình duyệt để báo lỗi ngay (backend vẫn kiểm tra lại). Trả lỗi hoặc null nếu hợp lệ. */
export function phoneError(input: string): string | null {
  if (!input.trim()) return 'Vui lòng nhập số điện thoại.';
  return normalizeVnPhone(input) ? null : 'Số điện thoại chưa đúng, vd 0912 345 678.';
}

/** Khách gửi SĐT để được gọi tư vấn. */
export async function sendConsultation(body: { phone: string; note?: string; sourcePath?: string }): Promise<void> {
  await api('/public/consultation-requests', { method: 'POST', body });
}
