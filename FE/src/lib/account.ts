// Đăng nhập chung cho cửa hàng: một trang đăng nhập, vào đúng khu theo vai trò (ADMIN -> /admin, AFFILIATE -> /affiliate/account).
import type { createApi } from './api';
import { createSessionStore, SESSION_KEY as ADMIN_KEY, type Session } from './admin/auth';
import type { KeyValueStore } from './storage';

type Api = ReturnType<typeof createApi>;

export const PARTNER_KEY = 'pv.partner.session';
export const CUSTOMER_KEY = 'pv.customer.session';

/** Khóa lưu phiên và trang đích theo vai trò; vai trò lạ thì không có khu để vào. */
const AREAS: Record<string, { key: string; to: string }> = {
  ADMIN: { key: ADMIN_KEY, to: '/admin' },
  AFFILIATE: { key: PARTNER_KEY, to: '/affiliate/account' },
  CUSTOMER: { key: CUSTOMER_KEY, to: '/account' },
};

export const areaFor = (role: string): { key: string; to: string } | null => AREAS[role] ?? null;

/**
 * Đăng nhập hoặc đăng ký; lưu phiên vào đúng khu và trả đường dẫn để chuyển tới. Vai trò không có khu thì không lưu gì.
 * `extra` là trường thêm của form đăng ký (vd `fullName` của khách).
 */
export async function signIn(api: Api, store: KeyValueStore, path: '/auth/login' | '/auth/register' | '/auth/register-customer', email: string, password: string, extra: Record<string, string> = {}): Promise<string> {
  const { data } = await api<Session>(path, { method: 'POST', body: { email, password, ...extra } });
  const area = areaFor(data.user.role);
  if (!area) throw new Error('Tài khoản này không có quyền vào khu vực nào.');
  createSessionStore(store, area.key).save({ accessToken: data.accessToken, refreshToken: data.refreshToken, user: data.user });
  return area.to;
}

/** Trang đích nếu máy này đã đăng nhập (ưu tiên quản trị, rồi CTV, rồi khách); chưa đăng nhập thì null. */
export function signedInTo(store: KeyValueStore): string | null {
  for (const role of ['ADMIN', 'AFFILIATE', 'CUSTOMER']) {
    const area = AREAS[role];
    if (createSessionStore(store, area.key).load()) return area.to;
  }
  return null;
}

/** Id tài khoản đang đăng nhập trên tab này (ưu tiên quản trị, rồi CTV, rồi khách); chưa đăng nhập thì null. */
export function signedInUserId(store: KeyValueStore): string | null {
  for (const role of ['ADMIN', 'AFFILIATE', 'CUSTOMER']) {
    const s = createSessionStore(store, AREAS[role].key).load();
    if (s) return s.user.id;
  }
  return null;
}

/**
 * Khách vừa được duyệt làm CTV: tài khoản đã đổi vai trò nhưng phiên khách đang lưu vẫn là vai trò cũ.
 * Làm mới phiên (máy chủ cấp token theo vai trò hiện tại) rồi chuyển sang khu tương ứng, không cần đăng nhập lại.
 * Trả đường dẫn khu mới; vai trò không đổi hoặc phiên đã hết thì ném lỗi (giữ nguyên phiên khách).
 */
export async function switchArea(api: Api, store: KeyValueStore, fromKey: string): Promise<string> {
  const from = createSessionStore(store, fromKey);
  const cur = from.load();
  if (!cur) throw new Error('Phiên đăng nhập đã hết, vui lòng đăng nhập lại.');
  const { data } = await api<{ accessToken: string; refreshToken: string }>('/auth/refresh', { method: 'POST', body: { refreshToken: cur.refreshToken } });
  const me = (await api<Session['user']>('/auth/me', { token: data.accessToken })).data;
  const area = areaFor(me.role);
  const next: Session = { accessToken: data.accessToken, refreshToken: data.refreshToken, user: { ...cur.user, ...me } };
  if (!area || area.key === fromKey) { from.save(next); throw new Error('Tài khoản chưa được chuyển sang khu cộng tác viên. Vui lòng thử lại sau.'); }
  createSessionStore(store, area.key).save(next);
  from.clear();
  return area.to;
}
