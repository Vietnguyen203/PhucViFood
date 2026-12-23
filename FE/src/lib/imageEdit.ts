// Tính toán cho trình chỉnh ảnh (khung cắt kéo góc/cạnh, xoay): hàm thuần, không phụ thuộc trình duyệt để kiểm thử được.
import { fitWithin } from './imageUpload';

export type AspectKey = 'free' | 'original' | '1:1' | '4:3' | '3:4' | '16:9' | '9:16' | '3:1';

export const ASPECT_OPTIONS: Array<{ key: AspectKey; label: string }> = [
  { key: 'free', label: 'Tự do' },
  { key: 'original', label: 'Gốc' },
  { key: '1:1', label: 'Vuông 1:1' },
  { key: '4:3', label: 'Ngang 4:3' },
  { key: '3:4', label: 'Dọc 3:4' },
  { key: '16:9', label: 'Ngang 16:9' },
  { key: '9:16', label: 'Dọc 9:16' },
  { key: '3:1', label: 'Banner 3:1' },
];

/** Kích thước ảnh sau khi xoay `turns` lần 90° (thuận chiều kim đồng hồ). */
export function rotatedSize(width: number, height: number, turns: number): { width: number; height: number } {
  return Math.abs(turns % 2) === 1 ? { width: height, height: width } : { width, height };
}

/** Tỷ lệ rộng/cao bị khóa của khung cắt; "gốc" lấy theo ảnh (đã xoay); "tự do" không khóa (null). */
export function aspectRatio(key: AspectKey, width: number, height: number): number | null {
  if (key === 'free') return null;
  if (key === 'original') return width / height;
  const [w, h] = key.split(':').map(Number);
  return w / h;
}

/** Khung cắt, tọa độ điểm ảnh của ảnh đã xoay. */
export interface Box { x: number; y: number; w: number; h: number }
/** Chỗ đang kéo: cả khung, một cạnh (n trên, s dưới, w trái, e phải) hoặc một góc. */
export type Handle = 'move' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Khung ban đầu: lớn nhất đúng tỷ lệ, nằm giữa ảnh; tự do thì lấy cả ảnh. */
export function initialBox(width: number, height: number, ratio: number | null): Box {
  if (ratio === null) return { x: 0, y: 0, w: width, h: height };
  const w = Math.min(width, height * ratio);
  const h = w / ratio;
  return { x: (width - w) / 2, y: (height - h) / 2, w, h };
}

/**
 * Kéo `handle` một đoạn (dx, dy) điểm ảnh. Khung luôn nằm trong ảnh, không nhỏ hơn `min`.
 * Có khóa tỷ lệ: kéo góc thì giữ góc đối diện, kéo cạnh thì giữ cạnh đối diện và căn giữa theo chiều kia.
 */
export function dragBox(box: Box, handle: Handle, dx: number, dy: number, width: number, height: number, ratio: number | null, min: number): Box {
  const { x, y, w, h } = box;
  const right = x + w, bottom = y + h;
  if (handle === 'move') return { x: clamp(x + dx, 0, width - w), y: clamp(y + dy, 0, height - h), w, h };
  const hasW = handle.includes('w'), hasE = handle.includes('e'), hasN = handle.includes('n'), hasS = handle.includes('s');
  if (ratio === null) {
    const left = hasW ? clamp(x + dx, 0, right - min) : x;
    const r = hasE ? clamp(right + dx, x + min, width) : right;
    const top = hasN ? clamp(y + dy, 0, bottom - min) : y;
    const b = hasS ? clamp(bottom + dy, y + min, height) : bottom;
    return { x: left, y: top, w: r - left, h: b - top };
  }
  const minW = Math.max(min, min * ratio);
  if ((hasW || hasE) && (hasN || hasS)) {
    // Góc: lấy chiều kéo nhiều hơn, giới hạn theo chỗ trống phía góc đang kéo.
    const fromX = w + (hasE ? dx : -dx);
    const fromY = (h + (hasS ? dy : -dy)) * ratio;
    const maxW = Math.min(hasE ? width - x : right, (hasS ? height - y : bottom) * ratio);
    const nw = clamp(Math.abs(fromX - w) >= Math.abs(fromY - w) ? fromX : fromY, Math.min(minW, maxW), maxW);
    const nh = nw / ratio;
    return { x: hasE ? x : right - nw, y: hasS ? y : bottom - nh, w: nw, h: nh };
  }
  if (hasW || hasE) {
    const cy = y + h / 2;
    const maxW = Math.min(hasE ? width - x : right, 2 * Math.min(cy, height - cy) * ratio);
    const nw = clamp(w + (hasE ? dx : -dx), Math.min(minW, maxW), maxW);
    const nh = nw / ratio;
    return { x: hasE ? x : right - nw, y: cy - nh / 2, w: nw, h: nh };
  }
  const cx = x + w / 2;
  const maxH = Math.min(hasS ? height - y : bottom, (2 * Math.min(cx, width - cx)) / ratio);
  const nh = clamp(h + (hasS ? dy : -dy), Math.min(minW / ratio, maxH), maxH);
  const nw = nh * ratio;
  return { x: cx - nw / 2, y: hasS ? y : bottom - nh, w: nw, h: nh };
}

/** Kích thước ảnh xuất ra: giữ tỷ lệ vùng cắt, cạnh dài không quá `maxSide`. */
export function outputSize(rect: { w: number; h: number }, maxSide: number): { width: number; height: number } {
  return fitWithin(Math.max(1, Math.round(rect.w)), Math.max(1, Math.round(rect.h)), maxSide);
}

/** Khung xem trước vừa trong hộp `maxW` x `maxH` theo tỷ lệ `ratio`. */
export function frameSize(ratio: number, maxW: number, maxH: number): { width: number; height: number } {
  return ratio >= maxW / maxH ? { width: maxW, height: Math.round(maxW / ratio) } : { width: Math.round(maxH * ratio), height: maxH };
}
