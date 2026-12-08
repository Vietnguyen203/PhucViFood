/** Chỉ số thẻ có mép trái gần vị trí cuộn nhất (dùng cho chấm vị trí của hàng vuốt ngang). */
export function nearestIndex(offsets: number[], scrollLeft: number): number {
  let best = 0;
  offsets.forEach((x, i) => {
    if (Math.abs(x - scrollLeft) < Math.abs(offsets[best] - scrollLeft)) best = i;
  });
  return best;
}

/** Kéo chuột quá ngưỡng này (px) thì coi là kéo, không phải bấm. */
export const DRAG_THRESHOLD = 6;
