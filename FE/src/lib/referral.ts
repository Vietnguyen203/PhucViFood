import type { KeyValueStore } from './storage';
import type { OrderCookie, ReferralCookie } from './types';

const REFERRAL_KEY = 'pv.referral';
const DAY_MS = 86_400_000;

/** Link CTV khách đã bấm gần nhất (bấm sau ghi đè bấm trước), kèm mã người xem do backend cấp. */
export interface StoredReferral extends ReferralCookie { visitorId: string }

/** Kết quả hợp lệ của API ghi nhận lượt bấm. */
export interface ClickResult { visitorId: string; cookie: ReferralCookie }

export function saveReferral(store: KeyValueStore, click: ClickResult): void {
  const value: StoredReferral = { ...click.cookie, visitorId: click.visitorId };
  store.setItem(REFERRAL_KEY, JSON.stringify(value));
}

/** Link CTV còn hiệu lực. Quá `maxAgeDays` kể từ lúc bấm thì coi như không có (và được xóa). */
export function loadReferral(store: KeyValueStore, now: number = Date.now()): StoredReferral | null {
  const raw = store.getItem(REFERRAL_KEY);
  if (!raw) return null;
  try {
    const r = JSON.parse(raw) as Partial<StoredReferral>;
    const clicked = typeof r.clickedAt === 'string' ? Date.parse(r.clickedAt) : NaN;
    if (typeof r.code !== 'string' || !r.code || typeof r.visitorId !== 'string' || Number.isNaN(clicked)) throw new Error('sai dạng');
    const maxAgeDays = typeof r.maxAgeDays === 'number' && r.maxAgeDays > 0 ? r.maxAgeDays : 30;
    if (now > clicked + maxAgeDays * DAY_MS) { store.removeItem(REFERRAL_KEY); return null; }
    return { code: r.code, channelCode: typeof r.channelCode === 'string' ? r.channelCode : null, clickedAt: r.clickedAt as string, maxAgeDays, visitorId: r.visitorId };
  } catch {
    store.removeItem(REFERRAL_KEY);
    return null;
  }
}

export function clearReferral(store: KeyValueStore): void {
  store.removeItem(REFERRAL_KEY);
}

/** Phần gửi kèm đơn hàng để backend ghi nhận CTV (không gồm visitorId). */
export function toOrderCookie(r: StoredReferral): OrderCookie {
  return { code: r.code, ...(r.channelCode ? { channelCode: r.channelCode } : {}), clickedAt: r.clickedAt, maxAgeDays: r.maxAgeDays };
}

/** Nơi đưa khách tới sau khi ghi nhận link giới thiệu: chỉ trang sản phẩm trong cửa hàng (`to=/products/{slug}`), còn lại về trang chủ.
 *  Không nhận địa chỉ tùy ý để link giới thiệu không bị lợi dụng làm link chuyển hướng. */
export function landingTarget(to: string | null | undefined): string {
  return typeof to === 'string' && /^\/products\/[a-z0-9-]{1,120}$/.test(to) ? to : '/';
}

/**
 * Đoán kênh khách đến khi link không ghi sẵn kênh (`?c=`), để CTV chỉ cần MỘT link dán ở mọi nơi.
 * Dựa vào dấu vết các ứng dụng để lại: tham số chúng gắn thêm vào link (fbclid, ttclid, zarsrc, utm_source...),
 * tên ứng dụng trong trình duyệt nhúng (Facebook, Messenger, Instagram, Zalo, TikTok) và trang trước đó (referrer).
 * Không đoán được (vd khách chép link rồi mở bằng Chrome) thì null: đơn vẫn tính cho CTV, chỉ không rõ kênh.
 */
export function detectChannel(args: { search: string; userAgent?: string; referrer?: string }): string | null {
  const q = new URLSearchParams(args.search);
  const utm = q.get('utm_source')?.trim().toLowerCase();
  if (utm && /^[a-z0-9_-]{1,50}$/.test(utm)) return utm;
  if (q.has('fbclid')) return 'facebook';
  if (q.has('ttclid')) return 'tiktok';
  if (q.has('zarsrc')) return 'zalo';
  if (q.has('gclid')) return 'google';

  const ua = args.userAgent ?? '';
  if (/Instagram/i.test(ua)) return 'instagram';
  if (/Messenger|FB_IAB\/Orca|FBAN\/Orca/i.test(ua)) return 'messenger';
  if (/FBAN\/|FBAV\/|FB_IAB|FBIOS/i.test(ua)) return 'facebook';
  if (/Zalo/i.test(ua)) return 'zalo';
  if (/musical_ly|Bytedance|TikTok|trill_/i.test(ua)) return 'tiktok';

  let host = '';
  try { host = args.referrer ? new URL(args.referrer).hostname.toLowerCase() : ''; } catch { host = ''; }
  const on = (...domains: string[]) => domains.some((d) => host === d || host.endsWith(`.${d}`));
  if (on('messenger.com')) return 'messenger';
  if (on('facebook.com', 'fb.com', 'fb.me')) return 'facebook';
  if (on('instagram.com')) return 'instagram';
  if (on('zalo.me', 'zaloapp.com')) return 'zalo';
  if (on('tiktok.com')) return 'tiktok';
  if (on('youtube.com', 'youtu.be')) return 'youtube';
  if (/(^|\.)google\.[a-z.]+$/.test(host)) return 'google';
  return null;
}
