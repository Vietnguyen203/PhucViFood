import { useEffect, useState } from 'react';
import { api } from './api';

/** Giữ kết quả trong chừng này rồi mới hỏi lại máy chủ (mọi thẻ sản phẩm dùng chung một lần gọi). */
const TTL_MS = 60_000;

let cached: { at: number; value: Promise<boolean> } | null = null;

/** Cửa hàng có đang quản lý tồn kho không (admin bật/tắt ở Cấu hình bán hàng). Lỗi mạng thì không lưu cache để lần sau hỏi lại. */
export function fetchStockTracking(): Promise<boolean> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.value;
  const value = api<{ stockTrackingEnabled: boolean }>('/public/catalog-settings').then((r) => r.data.stockTrackingEnabled === true);
  cached = { at: Date.now(), value };
  value.catch(() => { cached = null; });
  return value;
}

/** Xóa cache sau khi admin đổi công tắc để giao diện cập nhật ngay. */
export function resetStockTracking(): void {
  cached = null;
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
