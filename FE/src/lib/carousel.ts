/** Logic thuần cho các khối trượt (banner sản phẩm nổi bật). */

/** Thời gian mỗi slide đứng trước khi tự chuyển (ms). */
export const CAROUSEL_AUTO_MS = 6000;

/** Khoảng vuốt ngang tối thiểu (px) để tính là chuyển slide. */
export const SWIPE_MIN_PX = 40;

/** Đưa chỉ số về trong [0, count): đi quá cuối thì quay về đầu, lùi trước đầu thì sang cuối. */
export function wrapIndex(index: number, count: number): number {
  if (count <= 0) return 0;
  return ((index % count) + count) % count;
}

/**
 * Hướng chuyển từ một lần vuốt: vuốt sang trái (dx âm) là slide sau (+1), sang phải là slide trước (-1).
 * Vuốt ngắn hoặc chủ yếu theo chiều dọc (đang cuộn trang) thì không chuyển (0).
 */
export function swipeStep(dx: number, dy: number, minPx = SWIPE_MIN_PX): -1 | 0 | 1 {
  if (Math.abs(dx) < minPx || Math.abs(dx) <= Math.abs(dy)) return 0;
  return dx < 0 ? 1 : -1;
}
