/** Luật điều hướng của trình xem video kiểu Reels, thuần hàm để dễ kiểm thử. */

/** Chuyển sang video trước (-1) hoặc sau (+1); không vòng lại, đứng yên ở đầu và cuối danh sách. */
export function stepIndex(current: number, delta: number, length: number): number {
  if (length <= 0) return 0;
  return Math.min(length - 1, Math.max(0, current + delta));
}

/**
 * Hướng vuốt từ điểm chạm đầu tới điểm nhấc tay: vuốt lên (dy âm) = video sau (+1), vuốt xuống = video trước (-1).
 * Vuốt ngang cũng được (trái = sau, phải = trước) cho máy tính bảng xoay ngang. Vuốt ngắn hơn ngưỡng thì bỏ qua (0).
 */
export function swipeStep(dx: number, dy: number, threshold = 50): -1 | 0 | 1 {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (Math.max(ax, ay) < threshold) return 0;
  if (ay >= ax) return dy < 0 ? 1 : -1;
  return dx < 0 ? 1 : -1;
}

/** Bánh xe chuột: cuộn xuống = video sau. Bỏ qua cuộn rất nhẹ (bàn di chuột rung tay). */
export function wheelStep(deltaY: number, threshold = 30): -1 | 0 | 1 {
  if (Math.abs(deltaY) < threshold) return 0;
  return deltaY > 0 ? 1 : -1;
}
