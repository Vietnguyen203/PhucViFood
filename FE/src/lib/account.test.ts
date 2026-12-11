import { describe, expect, it, vi } from 'vitest';
import { createApi } from './api';
import { ApiError } from './api';
import { areaFor, authErrorMessage, returnState, safeReturnPath, signedInTo, signIn, switchArea } from './account';
import { MemoryStore } from './storage';

const ok = (data: unknown) => new Response(JSON.stringify({ success: true, data }), { status: 200 });
const apiWith = (handler: (url: string) => Response) => createApi({ baseUrl: '/api', fetch: vi.fn(async (u: string | URL | Request) => handler(String(u))) as unknown as typeof fetch });
const tokens = (role: string) => ({ user: { id: 'u1', email: 'a@b.vn', role }, accessToken: 'acc', refreshToken: 'r'.repeat(30) });

describe('đăng nhập chung', () => {
  it('ADMIN vào /admin, phiên lưu ở khóa quản trị', async () => {
    const store = new MemoryStore();
    const to = await signIn(apiWith(() => ok(tokens('ADMIN'))), store, '/auth/login', 'a@b.vn', 'x');
    expect(to).toBe('/admin');
    expect(store.getItem('pv.admin.session')).toContain('"acc"');
    expect(store.getItem('pv.partner.session')).toBeNull();
  });

  it('AFFILIATE vào khu CTV, phiên lưu ở khóa CTV', async () => {
    const store = new MemoryStore();
    const to = await signIn(apiWith(() => ok(tokens('AFFILIATE'))), store, '/auth/register', 'c@d.vn', 'x');
    expect(to).toBe('/affiliate/account');
    expect(store.getItem('pv.partner.session')).toContain('AFFILIATE');
    expect(store.getItem('pv.admin.session')).toBeNull();
  });

  it('CUSTOMER vào /account, phiên lưu ở khóa khách; trường thêm của form đăng ký được gửi đi', async () => {
    const store = new MemoryStore();
    let sent = '';
    const api = createApi({ baseUrl: '/api', fetch: vi.fn(async (_u: string | URL | Request, init?: RequestInit) => { sent = String(init?.body); return ok(tokens('CUSTOMER')); }) as unknown as typeof fetch });
    const to = await signIn(api, store, '/auth/register-customer', 'k@d.vn', 'x', { fullName: 'Khách A' });
    expect(to).toBe('/account');
    expect(JSON.parse(sent)).toEqual({ email: 'k@d.vn', password: 'x', fullName: 'Khách A' });
    expect(store.getItem('pv.customer.session')).toContain('CUSTOMER');
    expect(store.getItem('pv.admin.session')).toBeNull();
    expect(store.getItem('pv.partner.session')).toBeNull();
  });

  it('vai trò lạ: báo lỗi và không lưu phiên', async () => {
    const store = new MemoryStore();
    await expect(signIn(apiWith(() => ok(tokens('ROOT'))), store, '/auth/login', 'a@b.vn', 'x')).rejects.toThrow();
    for (const k of ['pv.admin.session', 'pv.partner.session', 'pv.customer.session']) expect(store.getItem(k)).toBeNull();
    expect(areaFor('ROOT')).toBeNull();
  });

  it('CSKH (SUPPORT) dùng khóa phiên quản trị và vào thẳng trang đơn hàng', async () => {
    const store = new MemoryStore();
    const to = await signIn(apiWith(() => ok(tokens('SUPPORT'))), store, '/auth/login', 'a@b.vn', 'x');
    expect(to).toBe('/admin/orders');
    expect(store.getItem('pv.admin.session')).toContain('SUPPORT');
    expect(signedInTo(store)).toBe('/admin/orders');
  });

  it('Team Kinh Doanh (TEAM) dùng chung khu CTV', async () => {
    const store = new MemoryStore();
    const to = await signIn(apiWith(() => ok(tokens('TEAM'))), store, '/auth/login', 'a@b.vn', 'x');
    expect(to).toBe('/affiliate/account');
    expect(store.getItem('pv.partner.session')).toContain('TEAM');
  });

  it('Ghi nhớ đăng nhập: chỉ đánh dấu khi chọn, đăng nhập lại không chọn thì bỏ dấu', async () => {
    const store = new MemoryStore();
    await signIn(apiWith(() => ok(tokens('CUSTOMER'))), store, '/auth/login', 'a@b.vn', 'x', {}, true);
    expect(store.getItem('pv.customer.session.remember')).toBe('1');
    await signIn(apiWith(() => ok(tokens('CUSTOMER'))), store, '/auth/login', 'a@b.vn', 'x');
    expect(store.getItem('pv.customer.session.remember')).toBeNull();
  });

  it('nhận ra máy đã đăng nhập, ưu tiên quản trị', async () => {
    const store = new MemoryStore();
    expect(signedInTo(store)).toBeNull();
    await signIn(apiWith(() => ok(tokens('AFFILIATE'))), store, '/auth/login', 'c@d.vn', 'x');
    expect(signedInTo(store)).toBe('/affiliate/account');
    await signIn(apiWith(() => ok(tokens('ADMIN'))), store, '/auth/login', 'a@b.vn', 'x');
    expect(signedInTo(store)).toBe('/admin');
  });

  it('khách đã đăng nhập: vào /account (sau quản trị và CTV)', async () => {
    const store = new MemoryStore();
    await signIn(apiWith(() => ok(tokens('CUSTOMER'))), store, '/auth/login', 'k@d.vn', 'x');
    expect(signedInTo(store)).toBe('/account');
    await signIn(apiWith(() => ok(tokens('AFFILIATE'))), store, '/auth/login', 'c@d.vn', 'x');
    expect(signedInTo(store)).toBe('/affiliate/account');
  });
});

describe('switchArea: khách vừa được duyệt CTV', () => {
  const customer = JSON.stringify({ accessToken: 'old', refreshToken: 'r'.repeat(30), user: { id: 'u1', email: 'a@b.vn', role: 'CUSTOMER', fullName: 'An' } });
  const routes = (role: string) => apiWith((url) => (url.endsWith('/auth/refresh') ? ok({ accessToken: 'new', refreshToken: 's'.repeat(30) }) : ok({ id: 'u1', email: 'a@b.vn', role })));

  it('làm mới phiên, chuyển sang khóa CTV, bỏ phiên khách', async () => {
    const store = new MemoryStore();
    store.setItem('pv.customer.session', customer);
    expect(await switchArea(routes('AFFILIATE'), store, 'pv.customer.session')).toBe('/affiliate/account');
    expect(store.getItem('pv.partner.session')).toContain('"new"');
    expect(store.getItem('pv.partner.session')).toContain('"fullName":"An"');
    expect(store.getItem('pv.customer.session')).toBeNull();
  });

  it('vai trò chưa đổi thì báo lỗi, giữ phiên khách (đã làm mới)', async () => {
    const store = new MemoryStore();
    store.setItem('pv.customer.session', customer);
    await expect(switchArea(routes('CUSTOMER'), store, 'pv.customer.session')).rejects.toThrow();
    expect(store.getItem('pv.customer.session')).toContain('"new"');
    expect(store.getItem('pv.partner.session')).toBeNull();
  });
});

describe('quay lại trang đang xem sau khi đăng nhập', () => {
  it('nhận đường dẫn trong web, kể cả query', () => {
    expect(safeReturnPath('/products/kho-ga?ref=abc')).toBe('/products/kho-ga?ref=abc');
    expect(safeReturnPath('/checkout')).toBe('/checkout');
    expect(returnState({ pathname: '/products/kho-ga', search: '?ref=abc' })).toEqual({ from: '/products/kho-ga?ref=abc' });
  });
  it.each([undefined, null, 42, '', 'https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)', '/login', '/login?x=1', '/register', '/forgot-password', '/reset-password?token=t', '/affiliate/register'])(
    'bỏ %j', (raw) => expect(safeReturnPath(raw)).toBeNull(),
  );
  it('không nhầm trang có tên bắt đầu giống trang đăng nhập', () => {
    expect(safeReturnPath('/login-help')).toBe('/login-help');
  });
});

describe('lời báo lỗi đăng nhập', () => {
  it.each([
    [401, 'Email hoặc mật khẩu không đúng.'], [403, 'Tài khoản này đã bị khóa hoặc không có quyền đăng nhập.'],
    [409, 'Email này đã được đăng ký, hãy đăng nhập.'], [429, 'Thử quá nhiều lần, vui lòng đợi một chút.'],
  ])('%i', (status, text) => expect(authErrorMessage(new ApiError(status, 'X', 'm'))).toBe(text));
});
