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

/** Sai số (px) khi so vị trí cuộn với hai đầu hàng. */
export const SCROLL_EDGE_PX = 4;

/**
 * Vị trí cuộn tiếp theo của một hàng cuộn ngang khi bấm mũi tên (mỗi lần một trang bề ngang).
 * Đã ở cuối mà bấm "sau" thì quay về đầu; đang ở đầu mà bấm "trước" thì sang cuối (quay vòng, không bị kẹt ở mép).
 */
export function wrapScrollTarget(
  pos: { scrollLeft: number; clientWidth: number; scrollWidth: number },
  dir: -1 | 1,
  edge = SCROLL_EDGE_PX,
): number {
  const max = Math.max(0, pos.scrollWidth - pos.clientWidth);
  if (dir === 1 && pos.scrollLeft >= max - edge) return 0;
  if (dir === -1 && pos.scrollLeft <= edge) return max;
  return Math.min(max, Math.max(0, pos.scrollLeft + dir * pos.clientWidth));
}
