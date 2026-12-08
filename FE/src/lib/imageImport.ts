import { ApiError, describeError, type ApiRequest, type ApiResult } from './api';

/** Ảnh đã nằm trên hệ thống: /api/public/uploads/<uuid>.<đuôi> (có thể kèm tên miền khi API ở nơi khác). */
const UPLOAD_PATH_RE = /^\/api\/public\/uploads\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$/;

/** Link ảnh ngoài (http/https, chưa phải ảnh đã tải lên hệ thống): loại link có thể hết hạn hoặc bị xóa ở nơi gốc. */
export function isExternalImage(url: string): boolean {
  let u: URL;
  try { u = new URL(url.trim()); } catch { return false; }
  return (u.protocol === 'http:' || u.protocol === 'https:') && !UPLOAD_PATH_RE.test(u.pathname);
}

type Adm = <T>(path: string, req?: ApiRequest) => Promise<ApiResult<T>>;

/** Nhờ server tải ảnh từ link về và lưu như ảnh tải lên; trả đường dẫn ảnh mới trên hệ thống. */
export async function importImage(adm: Adm, url: string): Promise<string> {
  const r = await adm<{ url: string }>('/products/images/import', { method: 'POST', body: { url: url.trim() }, timeoutMs: 45_000 });
  return r.data.url;
}

/** Câu lỗi khi tải ảnh từ link: ưu tiên lý do cụ thể server trả (vd link hết hạn, ảnh quá lớn). */
export function importErrorText(e: unknown): string {
  if (e instanceof ApiError && Array.isArray(e.details)) {
    const msgs = (e.details as Array<{ messages?: unknown }>).flatMap((d) => (Array.isArray(d.messages) ? d.messages : [])).filter((m): m is string => typeof m === 'string');
    if (msgs.length) return msgs.join('; ');
  }
  return describeError(e);
}
