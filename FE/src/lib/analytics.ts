// Đo lường cho cửa hàng: Google Analytics 4 và Meta (Facebook) Pixel.
// - Mã đo lường lấy từ backend (/public/seo/analytics, đặt bằng biến môi trường GA4_MEASUREMENT_ID, META_PIXEL_ID), không cần build lại.
// - Chỉ tải script của Google/Facebook SAU KHI khách bấm "Đồng ý" ở khung cookie (Nghị định 13/2023). Từ chối thì không tải gì.
// - Sự kiện mua hàng dùng mã đơn làm event_id/transaction_id: trùng với sự kiện Conversions API backend gửi nên Facebook không đếm đôi.
import { api } from './api';
import type { CartLine } from './cart';
import type { KeyValueStore } from './storage';

export interface AnalyticsIds { ga4Id: string | null; metaPixelId: string | null }
export type Consent = 'granted' | 'denied';

export const CONSENT_KEY = 'pv-cookie-consent-v1';
const GA4_RE = /^G-[A-Z0-9]{4,20}$/;
const PIXEL_RE = /^\d{5,20}$/;

/** Chỉ nhận mã đúng dạng (mã lạ không bao giờ được chèn vào URL script). */
export function sanitizeIds(raw: Partial<AnalyticsIds> | null | undefined): AnalyticsIds {
  const ga4Id = typeof raw?.ga4Id === 'string' && GA4_RE.test(raw.ga4Id) ? raw.ga4Id : null;
  const metaPixelId = typeof raw?.metaPixelId === 'string' && PIXEL_RE.test(raw.metaPixelId) ? raw.metaPixelId : null;
  return { ga4Id, metaPixelId };
}

export const hasAnyId = (ids: AnalyticsIds): boolean => !!(ids.ga4Id || ids.metaPixelId);

/** Chỉ nhớ "Đồng ý"; "Từ chối" không lưu nên lần vào lại hoặc tải lại trang sẽ hỏi lại. */
export function readConsent(store: KeyValueStore): Consent | null {
  return store.getItem(CONSENT_KEY) === 'granted' ? 'granted' : null;
}

export function writeConsent(store: KeyValueStore, value: Consent): void {
  if (value === 'granted') store.setItem(CONSENT_KEY, value);
  else store.removeItem(CONSENT_KEY);
}

export async function fetchAnalyticsIds(signal?: AbortSignal): Promise<AnalyticsIds> {
  return sanitizeIds((await api<AnalyticsIds>('/public/seo/analytics', { signal, timeoutMs: 8_000 })).data);
}

// ───────── Sự kiện thương mại (dữ liệu thuần, dễ test) ─────────

export interface TrackItem { id: string; name: string; price: number; quantity: number; variant?: string | null }

/** Dòng giỏ → món hàng của sự kiện đo lường. */
export const toTrackItem = (l: CartLine): TrackItem => ({ id: l.productId, name: l.name, price: l.price, quantity: l.quantity, variant: l.variantName });

/** Tham số sự kiện thương mại của GA4 (tiền VND). */
export function ga4Ecommerce(items: TrackItem[], value: number, extra: Record<string, unknown> = {}) {
  return {
    currency: 'VND',
    value,
    items: items.map((i) => ({ item_id: i.id, item_name: i.name, price: i.price, quantity: i.quantity, ...(i.variant ? { item_variant: i.variant } : {}) })),
    ...extra,
  };
}

/** Tham số sự kiện của Meta Pixel (content_ids là id sản phẩm, khớp Conversions API). */
export function pixelEcommerce(items: TrackItem[], value: number) {
  return {
    currency: 'VND',
    value,
    content_type: 'product',
    content_ids: [...new Set(items.map((i) => i.id))],
    contents: items.map((i) => ({ id: i.id, quantity: i.quantity, item_price: i.price })),
    num_items: items.reduce((n, i) => n + i.quantity, 0),
  };
}

// ───────── Nạp script và gửi sự kiện ─────────

type Gtag = (...args: unknown[]) => void;
type Fbq = ((...args: unknown[]) => void) & { queue?: unknown[]; loaded?: boolean; version?: string; push?: unknown; callMethod?: (...a: unknown[]) => void };
interface TrackingWindow { dataLayer?: unknown[]; gtag?: Gtag; fbq?: Fbq; _fbq?: Fbq }

let active: AnalyticsIds = { ga4Id: null, metaPixelId: null };
const w = () => (typeof window === 'undefined' ? null : (window as unknown as TrackingWindow));

function addScript(src: string): void {
  const s = document.createElement('script');
  s.async = true;
  s.src = src;
  document.head.appendChild(s);
}

/** Tải GA4 và Pixel (chỉ gọi khi khách đã đồng ý). Gọi lại nhiều lần không tải trùng. */
export function startTracking(ids: AnalyticsIds): void {
  const win = w();
  if (!win) return;
  if (ids.ga4Id && !active.ga4Id) {
    win.dataLayer = win.dataLayer ?? [];
    // gtag phải đẩy chính đối tượng `arguments` vào dataLayer (thư viện của Google đọc theo cách đó).
    // eslint-disable-next-line prefer-rest-params
    win.gtag = function gtag() { win.dataLayer!.push(arguments); };
    win.gtag('js', new Date());
    win.gtag('config', ids.ga4Id, { send_page_view: false }); // trang ảo của React gửi tay ở trackPageView
    addScript(`https://www.googletagmanager.com/gtag/js?id=${ids.ga4Id}`);
    active = { ...active, ga4Id: ids.ga4Id };
  }
  if (ids.metaPixelId && !active.metaPixelId) {
    if (!win.fbq) {
      const fbq = ((...args: unknown[]) => { if (fbq.callMethod) fbq.callMethod(...args); else fbq.queue!.push(args); }) as Fbq;
      fbq.queue = []; fbq.loaded = true; fbq.version = '2.0'; fbq.push = fbq;
      win.fbq = fbq; win._fbq = fbq;
      addScript('https://connect.facebook.net/en_US/fbevents.js');
    }
    win.fbq('init', ids.metaPixelId);
    active = { ...active, metaPixelId: ids.metaPixelId };
  }
}

/** Khách rút lại đồng ý: xóa cookie đo lường đã tạo rồi tải lại trang để gỡ script. */
export function clearTrackingCookies(): void {
  const host = location.hostname;
  const domains = ['', host, `.${host}`, `.${host.split('.').slice(-2).join('.')}`];
  for (const raw of document.cookie.split(';')) {
    const name = raw.split('=')[0]?.trim();
    if (!name || !/^(_ga|_gid|_gat|_fbp|_fbc)/.test(name)) continue;
    for (const d of domains) document.cookie = `${name}=; Max-Age=0; path=/${d ? `; domain=${d}` : ''}`;
  }
}

export function trackPageView(path: string): void {
  const win = w();
  if (!win) return;
  if (active.ga4Id) win.gtag?.('event', 'page_view', { page_path: path, page_location: location.href, page_title: document.title });
  if (active.metaPixelId) win.fbq?.('track', 'PageView');
}

export function trackViewItem(item: TrackItem): void {
  const win = w();
  if (active.ga4Id) win?.gtag?.('event', 'view_item', ga4Ecommerce([item], item.price * item.quantity));
  if (active.metaPixelId) win?.fbq?.('track', 'ViewContent', { ...pixelEcommerce([item], item.price * item.quantity), content_name: item.name });
}

export function trackAddToCart(item: TrackItem): void {
  const win = w();
  if (active.ga4Id) win?.gtag?.('event', 'add_to_cart', ga4Ecommerce([item], item.price * item.quantity));
  if (active.metaPixelId) win?.fbq?.('track', 'AddToCart', { ...pixelEcommerce([item], item.price * item.quantity), content_name: item.name });
}

export function trackBeginCheckout(items: TrackItem[], value: number): void {
  const win = w();
  if (active.ga4Id) win?.gtag?.('event', 'begin_checkout', ga4Ecommerce(items, value));
  if (active.metaPixelId) win?.fbq?.('track', 'InitiateCheckout', pixelEcommerce(items, value));
}

export function trackPurchase(orderCode: string, items: TrackItem[], value: number, shipping: number): void {
  const win = w();
  if (active.ga4Id) win?.gtag?.('event', 'purchase', ga4Ecommerce(items, value, { transaction_id: orderCode, shipping }));
  if (active.metaPixelId) win?.fbq?.('track', 'Purchase', pixelEcommerce(items, value), { eventID: orderCode });
}
