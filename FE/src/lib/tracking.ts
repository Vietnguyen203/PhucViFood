import { api } from './api';
import type { KeyValueStore } from './storage';
import { loadReferral, saveReferral, type ClickResult } from './referral';
import { currentSource, DIRECT_SOURCE, visitorId } from './visit';

/** Loại tương tác backend ghi nhận (chỉ để thống kê cho CTV, không liên quan tiền). */
export type TrackingEventType = 'PRODUCT_VIEW' | 'ADD_TO_CART' | 'CHECKOUT_START';

type ClickResponse = { valid: false } | ({ valid: true } & ClickResult);

/**
 * Ghi nhận khách bấm link CTV /r/{mã}?c={kênh}. Hợp lệ thì lưu cookie (bấm sau ghi đè bấm trước) để gửi kèm khi đặt hàng.
 * Trả về true nếu mã hợp lệ. Mọi lỗi đều được nuốt: theo dõi không bao giờ được làm hỏng việc xem hàng.
 */
export async function trackReferralClick(store: KeyValueStore, code: string, channel: string | null, landingPath: string, signal?: AbortSignal): Promise<boolean> {
  try {
    const existing = loadReferral(store);
    const { data } = await api<ClickResponse>('/public/referrals/click', {
      method: 'POST', signal,
      body: { code, ...(channel ? { channel } : {}), ...(existing ? { visitorId: existing.visitorId } : {}), landingPath: landingPath.slice(0, 500) },
    });
    if (!data.valid) return false;
    saveReferral(store, data);
    return true;
  } catch {
    return false;
  }
}

/**
 * Ghi một tương tác của khách. Có link CTV còn hạn thì tính cho CTV đó; không có thì ghi là khách tự vào kèm nguồn của lượt đang xem.
 * Gửi xong không chờ, lỗi bị bỏ qua.
 */
export function trackEvent(store: KeyValueStore, type: TrackingEventType, productId?: string): void {
  const ref = loadReferral(store);
  const who = ref
    ? { code: ref.code, visitorId: ref.visitorId, ...(ref.channelCode ? { channel: ref.channelCode } : {}) }
    : { visitorId: visitorId(store), source: currentSource(store) ?? DIRECT_SOURCE };
  void api('/public/tracking/events', { method: 'POST', body: { ...who, type, ...(productId ? { productId } : {}) } }).catch(() => undefined);
}
