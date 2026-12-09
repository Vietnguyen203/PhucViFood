// Tính toán hình học cho biểu đồ SVG tự vẽ (đường, tròn, cột). Không phụ thuộc React để test được.

/** Giá trị đỉnh trục tròn số đẹp (1, 2, 5 × 10ⁿ) để vạch chia dễ đọc; tất cả bằng 0 thì đỉnh là 1. */
export function niceMax(max: number): number {
  if (!(max > 0)) return 1;
  const pow = 10 ** Math.floor(Math.log10(max));
  for (const m of [1, 2, 5, 10]) if (m * pow >= max) return m * pow;
  return 10 * pow;
}

/** Các vạch chia trục dọc từ 0 tới đỉnh (số nguyên, vì đơn vị là lượt). */
export function axisTicks(top: number, count = 4): number[] {
  const step = Math.max(1, Math.ceil(top / count));
  const ticks: number[] = [];
  for (let v = 0; v <= top; v += step) ticks.push(v);
  return ticks;
}

/** Tọa độ x của điểm thứ i khi trải đều n điểm trên bề rộng `width` (một điểm thì nằm giữa). */
export const pointX = (i: number, n: number, width: number): number => (n <= 1 ? width / 2 : (i / (n - 1)) * width);

/** Đường gấp khúc SVG (`M x y L ...`) đi qua các giá trị, trục dọc từ 0 tới `top`, gốc ở dưới. */
export function linePath(values: number[], width: number, height: number, top: number): string {
  return values.map((v, i) => `${i === 0 ? 'M' : 'L'}${round(pointX(i, values.length, width))} ${round(height - (v / top) * height)}`).join(' ');
}

/** Điểm gần nhất theo trục ngang (để hiện số liệu khi rê chuột/chạm). */
export function nearestIndex(x: number, n: number, width: number): number {
  if (n <= 1) return 0;
  return Math.min(n - 1, Math.max(0, Math.round((x / width) * (n - 1))));
}

export interface DonutSlice<T> { item: T; value: number; share: number; path: string }

/**
 * Các lát của biểu đồ tròn rỗng giữa (donut) tâm (cx, cy), bán kính ngoài r, trong `inner`. Bỏ lát 0.
 * Chỉ một lát thì vẽ hai nửa để SVG không mất vòng tròn khép kín.
 */
export function donutSlices<T>(items: T[], value: (t: T) => number, cx: number, cy: number, r: number, inner: number): DonutSlice<T>[] {
  const total = items.reduce((s, t) => s + Math.max(0, value(t)), 0);
  if (total <= 0) return [];
  let angle = -Math.PI / 2;
  const slices: DonutSlice<T>[] = [];
  for (const item of items) {
    const v = Math.max(0, value(item));
    if (v === 0) continue;
    const sweep = (v / total) * Math.PI * 2;
    const path = sweep >= Math.PI * 2 - 1e-9
      ? ring(cx, cy, r, inner, angle)
      : arc(cx, cy, r, inner, angle, angle + sweep);
    slices.push({ item, value: v, share: v / total, path });
    angle += sweep;
  }
  return slices;
}

/** Gộp phần đuôi thành một mục "Khác" khi có quá nhiều mục (biểu đồ tròn khó đọc khi quá 5-6 lát). */
export function topWithOther<T>(items: T[], value: (t: T) => number, keep: number, other: (rest: T[]) => T): T[] {
  const sorted = [...items].sort((a, b) => value(b) - value(a));
  if (sorted.length <= keep + 1) return sorted;
  return [...sorted.slice(0, keep), other(sorted.slice(keep))];
}

/** Phần trăm làm tròn để hiển thị ("12%", nhỏ hơn 1% thì "<1%"). */
export const percent = (share: number): string => (share > 0 && share < 0.01 ? '<1%' : `${Math.round(share * 100)}%`);

const round = (n: number) => Math.round(n * 10) / 10;
const pt = (cx: number, cy: number, r: number, a: number) => `${round(cx + r * Math.cos(a))} ${round(cy + r * Math.sin(a))}`;

function arc(cx: number, cy: number, r: number, inner: number, a0: number, a1: number): string {
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M${pt(cx, cy, r, a0)} A${r} ${r} 0 ${large} 1 ${pt(cx, cy, r, a1)} L${pt(cx, cy, inner, a1)} A${inner} ${inner} 0 ${large} 0 ${pt(cx, cy, inner, a0)} Z`;
}

function ring(cx: number, cy: number, r: number, inner: number, a0: number): string {
  const mid = a0 + Math.PI;
  return `${arc(cx, cy, r, inner, a0, mid)} ${arc(cx, cy, r, inner, mid, a0 + Math.PI * 2)}`;
}

/** Bề rộng dành cho một nhãn ngày đầy đủ (dd/mm/yyyy, chữ 11px) kèm khoảng hở, tính bằng px. */
export const DATE_LABEL_SPACE = 78;

/**
 * Mốc nào trên trục ngang được ghi nhãn: thưa dần theo bề rộng để nhãn ngày đầy đủ không chồng nhau.
 * Luôn có mốc đầu và mốc cuối; bỏ mốc quá sát mốc cuối.
 */
export function axisLabelIndexes(n: number, width: number, space = DATE_LABEL_SPACE): Set<number> {
  if (n <= 0) return new Set();
  const fit = Math.max(2, Math.floor(width / space));
  const every = Math.max(1, Math.ceil(n / fit));
  const last = n - 1;
  const out = new Set<number>([last]);
  for (let i = 0; i < n; i += every) if (last - i >= every) out.add(i);
  return out;
}
