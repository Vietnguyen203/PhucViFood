/** Bộ ảnh sản phẩm: ảnh chính (imageUrl) đứng đầu, sau đó các ảnh phụ (galleryUrls) theo thứ tự admin xếp. */

/** Số ảnh phụ tối đa (khớp backend). */
export const GALLERY_MAX = 8;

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
