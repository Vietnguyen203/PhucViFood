import { SHIPPING_ESTIMATE } from './cart';
import type { KeyValueStore } from './storage';

/**
 * Gợi ý miễn phí giao hàng ở trang sản phẩm: tính trên giỏ hiện có cộng số lượng đang chọn (tạm tính, theo SHIPPING_ESTIMATE).
 * percent: 0-100 để vẽ thanh tiến độ.
 */
export function freeShipHint(cartSubtotal: number, adding: number, threshold: number = SHIPPING_ESTIMATE.freeThreshold) {
  const total = Math.max(0, cartSubtotal) + Math.max(0, adding);
  const remaining = Math.max(0, threshold - total);
  return { reached: remaining === 0, remaining, percent: threshold > 0 ? Math.min(100, Math.round((total / threshold) * 100)) : 100 };
}

/** Sản phẩm đã xem: lưu ở máy khách, chỉ tên, slug, ảnh (không lưu giá để khỏi hiện giá cũ). */
export interface RecentProduct { id: string; slug: string; name: string; imageUrl: string | null }

export const RECENT_KEY = 'pv.recent.products';
export const RECENT_MAX = 12;

export function readRecent(store: KeyValueStore): RecentProduct[] {
  try {
    const raw = JSON.parse(store.getItem(RECENT_KEY) ?? '[]') as unknown;
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((r): r is RecentProduct => !!r && typeof r.id === 'string' && typeof r.slug === 'string' && r.slug !== '' && typeof r.name === 'string')
      .map((r) => ({ id: r.id, slug: r.slug, name: r.name, imageUrl: typeof r.imageUrl === 'string' ? r.imageUrl : null }))
      .slice(0, RECENT_MAX);
  } catch {
    return [];
  }
}

/** Đưa sản phẩm lên đầu danh sách đã xem (bỏ bản cũ trùng mã), giữ tối đa RECENT_MAX. Trả về danh sách mới. */
export function pushRecent(store: KeyValueStore, p: RecentProduct): RecentProduct[] {
  const next = [{ id: p.id, slug: p.slug, name: p.name, imageUrl: p.imageUrl }, ...readRecent(store).filter((r) => r.id !== p.id)].slice(0, RECENT_MAX);
  store.setItem(RECENT_KEY, JSON.stringify(next));
  return next;
}
