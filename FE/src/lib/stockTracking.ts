import { useEffect, useState } from 'react';
import { api } from './api';

/** Giữ kết quả trong chừng này rồi mới hỏi lại máy chủ (mọi thẻ sản phẩm dùng chung một lần gọi). */
const TTL_MS = 60_000;

/** Cấu hình công khai của catalog (GET /public/catalog-settings). */
export interface StoreSettings {
  stockTrackingEnabled: boolean;
  /** Landing page của mục "Sự kiện" trên menu (trang đang hiện mới đăng nhất); null thì ẩn mục này. */
  eventPage: { slug: string; title: string } | null;
}

let cached: { at: number; value: Promise<StoreSettings> } | null = null;

/** Một lần gọi dùng chung cho thẻ sản phẩm và menu. Lỗi mạng thì không lưu cache để lần sau hỏi lại. */
export function fetchStoreSettings(): Promise<StoreSettings> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.value;
  const value = api<Partial<StoreSettings>>('/public/catalog-settings').then((r) => ({
    stockTrackingEnabled: r.data.stockTrackingEnabled === true,
    eventPage: r.data.eventPage?.slug ? { slug: r.data.eventPage.slug, title: r.data.eventPage.title ?? '' } : null,
  }));
  cached = { at: Date.now(), value };
  value.catch(() => { cached = null; });
  return value;
}

/** Cửa hàng có đang quản lý tồn kho không (admin bật/tắt ở Cấu hình bán hàng). */
export function fetchStockTracking(): Promise<boolean> {
  return fetchStoreSettings().then((s) => s.stockTrackingEnabled);
}

/** Xóa cache sau khi admin đổi công tắc hoặc trang Sự kiện để giao diện cập nhật ngay. */
export function resetStockTracking(): void {
  cached = null;
}
export const resetStoreSettings = resetStockTracking;

/** Landing page của mục Sự kiện trên menu; null khi không có trang đang hiện, đang tải hoặc lỗi (lúc đó menu ẩn mục này). */
export function useEventPage(): StoreSettings['eventPage'] {
  const [value, setValue] = useState<StoreSettings['eventPage']>(null);
  useEffect(() => {
    let alive = true;
    fetchStoreSettings().then((s) => { if (alive) setValue(s.eventPage); }, () => undefined);
    return () => { alive = false; };
  }, []);
  return value;
}

/** null = chưa biết (đang tải hoặc lỗi). */
export function useStockTracking(): boolean | null {
  const [value, setValue] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    fetchStockTracking().then((v) => { if (alive) setValue(v); }, () => undefined);
    return () => { alive = false; };
  }, []);
  return value;
}

/**
 * Khách mua được không. Chỉ chặn "Hết hàng" khi chắc chắn đang quản lý tồn kho; chưa biết thì cho mua
 * (máy chủ vẫn kiểm tra khi đặt hàng nếu đang bật và báo lại ở bước thanh toán).
 */
export function canBuy(inStock: boolean, tracking: boolean | null): boolean {
  return tracking !== true || inStock;
}
