import { describe, expect, it, vi } from 'vitest';
import { ApiError, createApi } from '../api';
import { MemoryStore } from '../storage';
import { createAdminAuth, SESSION_KEY } from './auth';
import { buildQuery } from './query';

const ok = (data: unknown) => new Response(JSON.stringify({ success: true, data }), { status: 200 });
const fail = (status: number, code = 'UNAUTHORIZED') => new Response(JSON.stringify({ success: false, error: { code, message: 'x' } }), { status });
const user = { id: 'u1', email: 'a@b.vn', role: 'ADMIN' };
const bearer = (init: RequestInit) => (init.headers as Record<string, string>).authorization;

function setup(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const f = vi.fn(async (url: string | URL | Request, init?: RequestInit) => { calls.push({ url: String(url), init: init ?? {} }); return handler(String(url), init ?? {}); });
  const store = new MemoryStore();
  const lost = vi.fn();
  const auth = createAdminAuth({ api: createApi({ baseUrl: '/api', fetch: f as unknown as typeof fetch }), store, onSessionLost: lost });
  return { auth, store, calls, lost };
}
const seed = (store: MemoryStore, access = 'old') => store.setItem(SESSION_KEY, JSON.stringify({ accessToken: access, refreshToken: 'r'.repeat(30), user }));

describe('đăng nhập quản trị', () => {
  it('lưu phiên khi là ADMIN', async () => {
    const { auth, store } = setup(() => ok({ user, accessToken: 'a', refreshToken: 'r' }));
    await auth.login('a@b.vn', 'x');
    expect(auth.session()?.accessToken).toBe('a');
    expect(store.getItem(SESSION_KEY)).toContain('"a"');
  });
  it('từ chối tài khoản không phải ADMIN và không lưu phiên', async () => {
    const { auth } = setup(() => ok({ user: { ...user, role: 'AFFILIATE' }, accessToken: 'a', refreshToken: 'r' }));
    await expect(auth.login('a@b.vn', 'x')).rejects.toMatchObject({ status: 403 });
    expect(auth.session()).toBeNull();
  });
  it('khu nhận nhiều vai trò (quản trị + CSKH): CSKH vào được, CTV vẫn bị từ chối', async () => {
    const make = (role: string) => createAdminAuth({ api: createApi({ baseUrl: '/api', fetch: (async () => ok({ user: { ...user, role }, accessToken: 'a', refreshToken: 'r' })) as unknown as typeof fetch }), store: new MemoryStore(), role: ['ADMIN', 'SUPPORT'] });
    await expect(make('SUPPORT').login('a@b.vn', 'x')).resolves.toMatchObject({ user: { role: 'SUPPORT' } });
    await expect(make('AFFILIATE').login('a@b.vn', 'x')).rejects.toMatchObject({ status: 403 });
  });
  it('tab khác đã làm mới token trong lúc chờ: dùng luôn token mới, không gửi lại refresh token cũ', async () => {
    const { auth, store, calls } = setup((url, init) => {
      if (url.endsWith('/auth/refresh')) return ok({ user, accessToken: 'x', refreshToken: 'x' });
      if (bearer(init) === 'Bearer old') { // tab khác làm mới xong đúng lúc yêu cầu này bị 401
        store.setItem(SESSION_KEY, JSON.stringify({ accessToken: 'other', refreshToken: 'other-r', user }));
        return fail(401);
      }
      return ok([]);
    });
    seed(store);
    await auth.authed('/orders');
    expect(calls.map((c) => c.url)).toEqual(['/api/orders', '/api/orders']);
    expect(bearer(calls[1].init)).toBe('Bearer other');
  });
  it('đăng xuất xóa cả dấu Ghi nhớ đăng nhập', async () => {
    const { auth, store } = setup(() => ok({}));
    seed(store);
    store.setItem(`${SESSION_KEY}.remember`, '1');
    await auth.logout();
    expect(store.getItem(`${SESSION_KEY}.remember`)).toBeNull();
  });
  it('sai mật khẩu: ném ApiError, không có phiên', async () => {
    const { auth } = setup(() => fail(401, 'INVALID_CREDENTIALS'));
    await expect(auth.login('a@b.vn', 'x')).rejects.toBeInstanceOf(ApiError);
    expect(auth.session()).toBeNull();
  });
});

describe('khu vực CTV', () => {
  const aff = { ...user, role: 'AFFILIATE' };
  it('đăng ký lưu phiên dưới khóa riêng', async () => {
    const calls: string[] = [];
    const store = new MemoryStore();
    const f = vi.fn(async (url: string | URL | Request) => { calls.push(String(url)); return ok({ user: aff, accessToken: 'a', refreshToken: 'r' }); });
    const auth = createAdminAuth({ api: createApi({ baseUrl: '/api', fetch: f as unknown as typeof fetch }), store, role: 'AFFILIATE', sessionKey: 'pv.partner.session' });
    await auth.register('c@d.vn', 'matkhau1');
    expect(calls).toEqual(['/api/auth/register']);
    expect(store.getItem('pv.partner.session')).toContain('AFFILIATE');
    expect(store.getItem(SESSION_KEY)).toBeNull();
  });
  it('tài khoản ADMIN không vào được khu CTV', async () => {
    const f = vi.fn(async () => ok({ user, accessToken: 'a', refreshToken: 'r' }));
    const auth = createAdminAuth({ api: createApi({ baseUrl: '/api', fetch: f as unknown as typeof fetch }), store: new MemoryStore(), role: 'AFFILIATE', sessionKey: 'k' });
    await expect(auth.login('a@b.vn', 'x')).rejects.toMatchObject({ status: 403 });
    expect(auth.session()).toBeNull();
  });
});

describe('gọi API có token', () => {
  it('không có phiên: báo mất phiên', async () => {
    const { auth, lost } = setup(() => ok(1));
    await expect(auth.authed('/x')).rejects.toMatchObject({ status: 401 });
    expect(lost).toHaveBeenCalled();
  });
  it('gắn Bearer token', async () => {
    const { auth, store, calls } = setup(() => ok({ a: 1 }));
    seed(store);
    await auth.authed('/orders');
    expect(bearer(calls[0].init)).toBe('Bearer old');
  });
  it('401: làm mới rồi thử lại đúng một lần', async () => {
    const { auth, store, calls } = setup((url, init) => {
      if (url.endsWith('/auth/refresh')) return ok({ user, accessToken: 'new', refreshToken: 'r2' });
      return bearer(init) === 'Bearer new' ? ok('đã vào') : fail(401);
    });
    seed(store);
    expect((await auth.authed('/orders')).data).toBe('đã vào');
    expect(calls.map((c) => c.url)).toEqual(['/api/orders', '/api/auth/refresh', '/api/orders']);
    expect(auth.session()?.refreshToken).toBe('r2');
  });
  it('nhiều yêu cầu cùng 401 chỉ làm mới một lần', async () => {
    let refreshes = 0;
    const { auth, store } = setup(async (url, init) => {
      if (url.endsWith('/auth/refresh')) { refreshes++; await new Promise((r) => setTimeout(r, 10)); return ok({ user, accessToken: 'new', refreshToken: 'r2' }); }
      return bearer(init) === 'Bearer new' ? ok(1) : fail(401);
    });
    seed(store);
    await Promise.all([auth.authed('/a'), auth.authed('/b'), auth.authed('/c')]);
    expect(refreshes).toBe(1);
  });
  it('làm mới bị từ chối: xóa phiên và báo mất phiên', async () => {
    const { auth, store, lost } = setup((url) => (url.endsWith('/auth/refresh') ? fail(401, 'INVALID_REFRESH_TOKEN') : fail(401)));
    seed(store);
    await expect(auth.authed('/orders')).rejects.toMatchObject({ status: 401 });
    expect(auth.session()).toBeNull();
    expect(lost).toHaveBeenCalled();
  });
  it('làm mới gặp lỗi mạng: giữ phiên', async () => {
    const { auth, store, lost } = setup((url) => { if (url.endsWith('/auth/refresh')) throw new TypeError('net'); return fail(401); });
    seed(store);
    await expect(auth.authed('/orders')).rejects.toMatchObject({ code: 'NETWORK' });
    expect(auth.session()).not.toBeNull();
    expect(lost).not.toHaveBeenCalled();
  });
  it('lỗi khác 401 không làm mới', async () => {
    const { auth, store, calls } = setup(() => fail(403, 'FORBIDDEN'));
    seed(store);
    await expect(auth.authed('/orders')).rejects.toMatchObject({ status: 403 });
    expect(calls).toHaveLength(1);
  });
  it('đăng xuất xóa phiên dù máy chủ lỗi', async () => {
    const { auth, store } = setup(() => fail(500, 'X'));
    seed(store);
    await auth.logout();
    expect(auth.session()).toBeNull();
  });
});

describe('đổi mật khẩu', () => {
  it('gọi kèm token và lưu cặp token mới của phiên hiện tại', async () => {
    const { auth, store, calls } = setup(() => ok({ user, accessToken: 'new-a', refreshToken: 'n'.repeat(30) }));
    seed(store);
    const s = await auth.changePassword('cu', 'Moi@12345');
    expect(calls[0].url).toBe('/api/auth/change-password');
    expect(bearer(calls[0].init)).toBe('Bearer old');
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ currentPassword: 'cu', newPassword: 'Moi@12345' });
    expect(s.accessToken).toBe('new-a');
    expect(auth.session()?.refreshToken).toBe('n'.repeat(30));
  });
  it('sai mật khẩu hiện tại: ném lỗi và giữ nguyên phiên cũ', async () => {
    const { auth, store } = setup(() => fail(400, 'VALIDATION_ERROR'));
    seed(store);
    await expect(auth.changePassword('sai', 'Moi@12345')).rejects.toMatchObject({ status: 400 });
    expect(auth.session()?.accessToken).toBe('old');
  });
});

describe('token còn hạn và cập nhật hồ sơ', () => {
  const jwtWith = (exp: number) => `h.${btoa(JSON.stringify({ exp })).replace(/=+$/, '')}.s`;
  const nowSec = () => Math.floor(Date.now() / 1000);

  it('token còn hạn dùng thì trả luôn, không gọi làm mới', async () => {
    const { auth, store, calls } = setup(() => ok({}));
    const valid = jwtWith(nowSec() + 600);
    seed(store, valid);
    expect(await auth.freshAccessToken()).toBe(valid);
    expect(calls).toHaveLength(0);
  });
  it('token sắp hết hạn thì làm mới trước rồi trả token mới', async () => {
    const fresh = jwtWith(nowSec() + 900);
    const { auth, store, calls } = setup(() => ok({ user, accessToken: fresh, refreshToken: 'n'.repeat(30) }));
    seed(store, jwtWith(nowSec() + 5));
    expect(await auth.freshAccessToken()).toBe(fresh);
    expect(calls[0].url).toBe('/api/auth/refresh');
    expect(auth.session()?.accessToken).toBe(fresh);
  });
  it('chưa đăng nhập, hoặc làm mới thất bại: trả null (đặt hàng vẫn tiếp tục như khách vãng lai)', async () => {
    const none = setup(() => ok({}));
    expect(await none.auth.freshAccessToken()).toBeNull();
    const failing = setup(() => fail(401));
    seed(failing.store, jwtWith(nowSec() - 10));
    expect(await failing.auth.freshAccessToken()).toBeNull();
  });
  it('cập nhật họ tên: gọi PATCH /auth/me kèm token và lưu vào phiên', async () => {
    const { auth, store, calls } = setup(() => ok({ ...user, fullName: 'Khách Mới' }));
    seed(store);
    const s = await auth.updateProfile('Khách Mới');
    expect(calls[0].url).toBe('/api/auth/me');
    expect(calls[0].init.method).toBe('PATCH');
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ fullName: 'Khách Mới' });
    expect(s.user.fullName).toBe('Khách Mới');
    expect(auth.session()?.user.fullName).toBe('Khách Mới');
  });
});

describe('buildQuery', () => {
  it('rỗng', () => expect(buildQuery()).toBe(''));
  it('trang 1 không ghi, bỏ giá trị rỗng', () => {
    expect(buildQuery({ page: 1, filters: { status: '', x: undefined } })).toBe('');
  });
  it('đủ tham số', () => {
    const s = decodeURIComponent(buildQuery({ page: 2, pageSize: 20, sort: '-placedAt', q: ' abc ', filters: { status: 'PLACED', isVisible: false, placedAt: { gte: '2026-01-01', lte: '' } }, extra: { tier: 'VIP' } }));
    expect(s).toBe('?page=2&pageSize=20&sort=-placedAt&q=abc&filter[status]=PLACED&filter[isVisible]=false&filter[placedAt][gte]=2026-01-01&tier=VIP');
  });
});
