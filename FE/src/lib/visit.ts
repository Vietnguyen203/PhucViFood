// Ghi lượt vào web của mọi khách (cả khách không qua link CTV) và nhớ nguồn của lượt đang xem, để admin biết khách đến từ đâu.
// Chỉ để thống kê: không lưu thông tin cá nhân, mọi lỗi bị bỏ qua để không làm hỏng việc xem hàng.
import { api } from './api';
import { detectChannel, loadReferral } from './referral';
import type { KeyValueStore } from './storage';

const VISIT_KEY = 'pv.visit';
const VISITOR_KEY = 'pv.visitor';
/** Im lặng quá 30 phút thì lần mở web sau là lượt vào mới. */
export const VISIT_IDLE_MS = 30 * 60_000;
/** Nguồn khi không có dấu vết nào: khách gõ thẳng địa chỉ, mở từ dấu trang, hoặc ứng dụng không cho biết. */
export const DIRECT_SOURCE = 'direct';
const SOURCE_RE = /^[a-z0-9_-]{1,50}$/;

export interface VisitState { source: string; lastAt: number }

/**
 * Nguồn mới của lần mở trang này, hoặc null nếu không có dấu vết nguồn mới (đi tiếp trong web, gõ thẳng).
 * Dùng chung cách đoán kênh với link CTV (utm_source, fbclid, ứng dụng nhúng, trang trước); trang trước là web khác
 * mà không nhận ra thì ghi "referral" (bing, coccoc riêng). Trang trước là chính web này thì bỏ qua.
 */
export function detectSource(args: { search: string; userAgent?: string; referrer?: string; ownHost: string }): string | null {
  let host = '';
  try { host = args.referrer ? new URL(args.referrer).hostname.toLowerCase() : ''; } catch { host = ''; }
  const external = host !== '' && host !== args.ownHost.toLowerCase();
  const found = detectChannel({ search: args.search, userAgent: args.userAgent, referrer: external ? args.referrer : undefined });
  if (found && SOURCE_RE.test(found)) return found;
  if (!external) return null;
  if (host === 'bing.com' || host.endsWith('.bing.com')) return 'bing';
  if (host === 'coccoc.com' || host.endsWith('.coccoc.com')) return 'coccoc';
  return 'referral';
}

/**
 * Lượt vào tiếp theo: lượt mới nếu chưa có, đã im quá 30 phút, hoặc vừa đến từ một nguồn khác nguồn đang xem.
 * Không thì vẫn là lượt cũ (chỉ cập nhật lúc hoạt động gần nhất).
 */
export function nextVisit(prev: VisitState | null, incoming: string | null, now: number): { state: VisitState; isNew: boolean } {
  const expired = !prev || now - prev.lastAt > VISIT_IDLE_MS;
  if (expired || (incoming !== null && incoming !== prev.source)) return { state: { source: incoming ?? DIRECT_SOURCE, lastAt: now }, isNew: true };
  return { state: { source: prev.source, lastAt: now }, isNew: false };
}

function loadVisit(store: KeyValueStore): VisitState | null {
  try {
    const v = JSON.parse(store.getItem(VISIT_KEY) ?? 'null') as Partial<VisitState> | null;
    return v && typeof v.source === 'string' && SOURCE_RE.test(v.source) && typeof v.lastAt === 'number' ? { source: v.source, lastAt: v.lastAt } : null;
  } catch { return null; }
}

const newId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

/** Mã người xem: lấy theo link CTV đã bấm nếu có (để khớp lượt bấm), không thì một mã ngẫu nhiên lưu trên máy. */
export function visitorId(store: KeyValueStore): string {
  const ref = loadReferral(store);
  if (ref) return ref.visitorId;
  const saved = store.getItem(VISITOR_KEY);
  if (saved && /^[0-9a-f-]{36}$/i.test(saved)) return saved;
  const id = newId();
  store.setItem(VISITOR_KEY, id);
  return id;
}

/** Nguồn của lượt đang xem (gửi kèm khi đặt hàng, ghi kèm tương tác); hết lượt thì null. */
export function currentSource(store: KeyValueStore, now: number = Date.now()): string | null {
  const v = loadVisit(store);
  return v && now - v.lastAt <= VISIT_IDLE_MS ? v.source : null;
}

/**
 * Gọi khi mở web hoặc chuyển trang: xác định lượt vào (xem `nextVisit`) và gửi lên máy chủ nếu là lượt mới.
 * `source` đã biết (vd kênh của link CTV vừa bấm) thì dùng thay cho tự đoán.
 */
export function noteVisit(store: KeyValueStore, opts: { landingPath: string; source?: string | null; now?: number }): void {
  const now = opts.now ?? Date.now();
  const incoming = opts.source !== undefined ? opts.source
    : typeof window === 'undefined' ? null
      : detectSource({ search: window.location.search, userAgent: navigator.userAgent, referrer: document.referrer, ownHost: window.location.hostname });
  const { state, isNew } = nextVisit(loadVisit(store), incoming, now);
  store.setItem(VISIT_KEY, JSON.stringify(state));
  if (!isNew) return;
  const ref = loadReferral(store, now);
  void api('/public/tracking/visits', {
    method: 'POST',
    body: {
      visitorId: visitorId(store), source: state.source, landingPath: opts.landingPath.slice(0, 500),
      ...(ref ? { code: ref.code, ...(ref.channelCode ? { channel: ref.channelCode } : {}) } : {}),
    },
  }).catch(() => undefined);
}
