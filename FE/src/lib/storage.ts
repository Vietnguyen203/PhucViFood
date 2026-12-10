/** Phần của Web Storage mà ứng dụng dùng (để test thay bằng bộ nhớ giả). */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Bộ nhớ trong tiến trình, dùng khi localStorage không dùng được (chế độ riêng tư, bị chặn) và trong test. */
export class MemoryStore implements KeyValueStore {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null { return this.map.get(key) ?? null; }
  setItem(key: string, value: string): void { this.map.set(key, value); }
  removeItem(key: string): void { this.map.delete(key); }
}

/**
 * localStorage (hoặc sessionStorage) nhưng không bao giờ ném lỗi: truy cập có thể bị chặn hoặc đầy. Hỏng thì rơi về bộ nhớ
 * trong, giao diện vẫn chạy (chỉ không nhớ qua lần tải lại).
 */
export function safeStorage(kind: 'local' | 'session' = 'local'): KeyValueStore {
  const fallback = new MemoryStore();
  const native = (() => {
    try { return typeof window !== 'undefined' ? (kind === 'session' ? window.sessionStorage : window.localStorage) : null; } catch { return null; }
  })();
  return {
    getItem(key) { try { return native ? native.getItem(key) : fallback.getItem(key); } catch { return fallback.getItem(key); } },
    setItem(key, value) { try { if (native) native.setItem(key, value); else fallback.setItem(key, value); } catch { fallback.setItem(key, value); } },
    removeItem(key) { try { native?.removeItem(key); } catch { /* bỏ qua */ } fallback.removeItem(key); },
  };
}

/** Khóa phiên đăng nhập của từng khu (giữ khớp với lib/account.ts và lib/admin/auth.ts). */
export const AUTH_KEYS = ['pv.admin.session', 'pv.partner.session', 'pv.customer.session'];
/** Danh sách tab đang mở của web (id tab -> lần cuối báo còn sống), dùng chung qua localStorage. */
const TABS_KEY = 'pv.auth.tabs';
/** Id của tab này, giữ trong sessionStorage nên còn khi tải lại trang và mất khi đóng tab. */
const TAB_ID_KEY = 'pv.auth.tab';
/** Tab im lặng quá lâu coi như đã đóng (trình duyệt bị tắt đột ngột, điện thoại đóng ứng dụng). Tab ẩn có thể chỉ báo một lần mỗi phút. */
export const TAB_STALE_MS = 15 * 60_000;
const HEARTBEAT_MS = 30_000;

/** Khóa đánh dấu phiên của một khu được "Ghi nhớ đăng nhập" (giữ cả khi đóng trình duyệt). */
export const rememberKey = (sessionKey: string): string => `${sessionKey}.remember`;

/** Các tab còn sống trong danh sách đã lưu (bỏ tab quá hạn và dữ liệu hỏng). */
export function liveTabs(raw: string | null, now: number): Record<string, number> {
  const out: Record<string, number> = {};
  try {
    const v = JSON.parse(raw ?? '{}') as Record<string, unknown>;
    for (const [id, at] of Object.entries(v ?? {})) if (typeof at === 'number' && now - at < TAB_STALE_MS) out[id] = at;
  } catch { /* dữ liệu hỏng: coi như không có tab nào */ }
  return out;
}

/**
 * Tab vừa mở có phải là lần mở web đầu tiên sau khi đã đóng hết (đóng trình duyệt) không: không phải tải lại trang
 * của chính tab này và không còn tab nào khác đang mở. Khi đó phiên không được ghi nhớ phải bỏ.
 */
export function isNewBrowserSession(o: { reloadedTab: boolean; otherLiveTabs: number }): boolean {
  return !o.reloadedTab && o.otherLiveTabs === 0;
}

/**
 * Bắt đầu theo dõi tab này: bỏ phiên không ghi nhớ nếu web vừa được mở lại sau khi đóng hết tab, chuyển phiên cũ còn
 * trong sessionStorage (bản trước) sang localStorage, rồi định kỳ báo tab còn sống. Trả hàm dừng (dùng trong test).
 */
export function startTabSession(local: KeyValueStore, session: KeyValueStore, now: () => number = Date.now): () => void {
  const saved = session.getItem(TAB_ID_KEY);
  const id = saved ?? `${now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  const others = Object.keys(liveTabs(local.getItem(TABS_KEY), now())).filter((k) => k !== id).length;
  if (isNewBrowserSession({ reloadedTab: saved !== null, otherLiveTabs: others })) {
    for (const k of AUTH_KEYS) if (local.getItem(rememberKey(k)) !== '1') local.removeItem(k);
  }
  for (const k of AUTH_KEYS) {
    const old = session.getItem(k);
    if (old !== null) { if (local.getItem(k) === null) local.setItem(k, old); session.removeItem(k); }
  }
  session.setItem(TAB_ID_KEY, id);
  const write = (alive: boolean) => {
    const tabs = liveTabs(local.getItem(TABS_KEY), now());
    if (alive) tabs[id] = now(); else delete tabs[id];
    local.setItem(TABS_KEY, JSON.stringify(tabs));
  };
  write(true);
  if (typeof window === 'undefined') return () => {};
  const beat = () => write(true);
  const timer = window.setInterval(beat, HEARTBEAT_MS);
  // Rời trang (đóng tab, tải lại, đóng trình duyệt) thì xóa tab khỏi danh sách; quay lại từ bộ nhớ đệm thì báo lại.
  const leave = () => write(false);
  const back = (e: PageTransitionEvent) => { if (e.persisted) beat(); };
  const visible = () => { if (document.visibilityState === 'visible') beat(); };
  window.addEventListener('pagehide', leave);
  window.addEventListener('pageshow', back);
  document.addEventListener('visibilitychange', visible);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener('pagehide', leave);
    window.removeEventListener('pageshow', back);
    document.removeEventListener('visibilitychange', visible);
  };
}

let tabStarted = false;

/**
 * Nơi lưu phiên đăng nhập: localStorage, nên mọi tab của web dùng chung một phiên (mở tab mới không phải đăng nhập lại,
 * đăng xuất ở một tab là đăng xuất cả).
 * - Không chọn "Ghi nhớ đăng nhập": đóng hết tab (đóng trình duyệt) rồi mở lại web thì phải đăng nhập lại.
 * - Có chọn: giữ đăng nhập đến khi đăng xuất hoặc phiên hết hạn ở máy chủ.
 */
export function authStorage(): KeyValueStore {
  const local = safeStorage('local');
  if (!tabStarted && typeof window !== 'undefined') {
    tabStarted = true;
    startTabSession(local, safeStorage('session'));
  }
  return local;
}
