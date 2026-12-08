/** Bộ ảnh sản phẩm: ảnh chính (imageUrl) đứng đầu, sau đó các ảnh phụ (galleryUrls) theo thứ tự admin xếp. */

/** Số ảnh phụ tối đa (khớp backend). */
export const GALLERY_MAX = 8;

/** Độ dài tối đa của một đường dẫn ảnh (khớp backend IsImageRef). */
export const IMAGE_URL_MAX = 2000;
const UPLOAD_URL_RE = /^\/api\/public\/uploads\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$/;

/**
 * Lý do đường dẫn ảnh không được backend nhận (null là hợp lệ). Theo cùng quy tắc với IsImageRef của catalog:
 * ảnh đã tải lên (/api/public/uploads/<uuid>.<đuôi>) hoặc link http(s) có tên miền đầy đủ, tối đa 2000 ký tự.
 */
export function imageUrlProblem(url: string): string | null {
  const u = url.trim();
  if (u.length > IMAGE_URL_MAX) return `đường dẫn dài ${u.length} ký tự, tối đa ${IMAGE_URL_MAX}. Hãy tải ảnh về máy rồi bấm "Thêm ảnh từ máy"`;
  if (UPLOAD_URL_RE.test(u)) return null;
  if (u.startsWith('/')) return 'không phải ảnh đã tải lên hệ thống';
  let parsed: URL;
  try { parsed = new URL(u); } catch { return 'không phải đường dẫn hợp lệ'; }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return 'phải bắt đầu bằng http:// hoặc https://';
  if (!parsed.hostname.includes('.') || /\s/.test(u)) return 'không phải đường dẫn hợp lệ';
  return null;
}

/** Câu báo lỗi cho ảnh phụ sai đầu tiên (đánh số từ 1), null nếu tất cả hợp lệ. */
export function galleryProblem(urls: readonly string[]): string | null {
  for (let i = 0; i < urls.length; i++) {
    const p = imageUrlProblem(urls[i]);
    if (p) return `Ảnh phụ thứ ${i + 1}: ${p}. Gỡ ảnh đó hoặc thay ảnh khác.`;
  }
  return null;
}

/** Danh sách ảnh để hiển thị: bỏ rỗng và trùng, ảnh chính trước. API cũ chưa có galleryUrls thì chỉ còn ảnh chính. */
export function productImages(p: { imageUrl: string | null; galleryUrls?: string[] | null }): string[] {
  const all = [p.imageUrl, ...(p.galleryUrls ?? [])].map((u) => (u ?? '').trim()).filter(Boolean);
  return [...new Set(all)];
}

/** Đổi chỗ ảnh i với ảnh bên cạnh (step -1 sang trái, +1 sang phải); ra ngoài danh sách thì giữ nguyên. */
export function moveItem<T>(list: readonly T[], i: number, step: -1 | 1): T[] {
  const j = i + step;
  if (i < 0 || i >= list.length || j < 0 || j >= list.length) return [...list];
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** Thêm ảnh vào cuối, bỏ trùng và không vượt quá giới hạn. */
export function appendImages(list: readonly string[], urls: readonly string[], max = GALLERY_MAX): string[] {
  const next = [...list];
  for (const u of urls.map((x) => x.trim()).filter(Boolean)) {
    if (next.length >= max) break;
    if (!next.includes(u)) next.push(u);
  }
  return next;
}

/** Vị trí ảnh kế tiếp, vòng lại đầu/cuối. */
export const wrapIndex = (i: number, n: number) => (n > 0 ? ((i % n) + n) % n : 0);
