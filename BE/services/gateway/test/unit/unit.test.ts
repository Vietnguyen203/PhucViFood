import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config/app-config';
import { clientIp } from '../../src/proxy/client-ip';
import { isSafePath } from '../../src/proxy/routes';
import { buildRules, RateLimiter } from '../../src/rate-limit/rate-limiter';

describe('loadConfig', () => {
  it('mặc định: cổng 3000, giới hạn tốc độ bật', () => {
    const c = loadConfig({});
    expect(c.port).toBe(3000);
    expect(c.trustProxyHops).toBe(0);
    expect(c.rateLimit.enabled).toBe(true);
  });
  it('báo mọi lỗi một lượt', () => {
    expect(() => loadConfig({ GATEWAY_PORT: '0', TRUST_PROXY_HOPS: '-1' })).toThrowError(
      /GATEWAY_PORT[\s\S]*TRUST_PROXY_HOPS/,
    );
  });
  it('không đọc PORT chung của .env', () => {
    expect(loadConfig({ PORT: '3001' }).port).toBe(3000);
    expect(loadConfig({ GATEWAY_PORT: '8080' }).port).toBe(8080);
  });
  it('RATE_LIMIT_ENABLED=false tắt giới hạn', () => {
    expect(loadConfig({ RATE_LIMIT_ENABLED: 'false' }).rateLimit.enabled).toBe(false);
  });
});

describe('isSafePath', () => {
  it.each(['/orders', '/public/orders/PV-261125-ABCD', '/users/0191e2c0-aaaa-7bbb-8ccc-123456789abc'])('cho phép %s', (p) => expect(isSafePath(p)).toBe(true));
  it.each(['/orders/../internal/x', '/orders/./x', '/orders//x', '/orders/%2e%2e/internal', '/orders/%2E%2E/x', '/a%2fb', '/a%5cb', '/a\\b', '/a%00b'])('chặn %s', (p) => expect(isSafePath(p)).toBe(false));
});

describe('clientIp', () => {
  const req = (remote: string | undefined, xff?: string) => ({ socket: { remoteAddress: remote }, headers: xff === undefined ? {} : { 'x-forwarded-for': xff } }) as never;
  it('không tin proxy thì bỏ qua X-Forwarded-For (client tự khai được)', () => {
    expect(clientIp(req('10.0.0.9', '6.6.6.6'), 0)).toBe('10.0.0.9');
  });
  it('IPv4 trong IPv6 được chuẩn hóa', () => {
    expect(clientIp(req('::ffff:203.0.113.5'), 0)).toBe('203.0.113.5');
  });
  it('một proxy tin cậy: lấy phần tử cuối, bỏ phần client tự thêm ở đầu', () => {
    expect(clientIp(req('172.18.0.2', '6.6.6.6, 203.0.113.5'), 1)).toBe('203.0.113.5');
  });
  it('hai proxy tin cậy: lấy phần tử thứ hai từ cuối', () => {
    expect(clientIp(req('172.18.0.2', '6.6.6.6, 203.0.113.5, 172.18.0.3'), 2)).toBe('203.0.113.5');
  });
  it('thiếu hoặc ngắn hơn số proxy thì dùng địa chỉ kết nối', () => {
    expect(clientIp(req('172.18.0.2'), 1)).toBe('172.18.0.2');
    expect(clientIp(req('172.18.0.2', '203.0.113.5'), 2)).toBe('172.18.0.2');
  });
});

describe('RateLimiter', () => {
  let limiter: RateLimiter;
  afterEach(() => limiter?.stop());
  const cfg = { enabled: true, globalPerMin: 5, authPerMin: 2, publicWritePerMin: 3 };
  const make = () => {
    let t = 1_000_000;
    limiter = new RateLimiter(buildRules(cfg), () => t);
    return { advance: (ms: number) => { t += ms; } };
  };

  it('cho phép đến hết hạn mức rồi chặn kèm số giây chờ', () => {
    make();
    for (let i = 0; i < 5; i++) expect(limiter.check('1.1.1.1', 'GET', '/products').allowed).toBe(true);
    const blocked = limiter.check('1.1.1.1', 'GET', '/products');
    expect(blocked).toMatchObject({ allowed: false, remaining: 0 });
    expect(blocked.retryAfterSec).toBeGreaterThan(0);
    expect(blocked.retryAfterSec).toBeLessThanOrEqual(60);
  });
  it('mỗi IP một hạn mức riêng', () => {
    make();
    for (let i = 0; i < 5; i++) limiter.check('1.1.1.1', 'GET', '/products');
    expect(limiter.check('1.1.1.1', 'GET', '/products').allowed).toBe(false);
    expect(limiter.check('2.2.2.2', 'GET', '/products').allowed).toBe(true);
  });
  it('hết cửa sổ thì đếm lại', () => {
    const clock = make();
    for (let i = 0; i < 5; i++) limiter.check('1.1.1.1', 'GET', '/products');
    clock.advance(60_001);
    expect(limiter.check('1.1.1.1', 'GET', '/products').allowed).toBe(true);
  });
  it('đăng nhập bị luật riêng chặt hơn luật chung', () => {
    make();
    expect(limiter.check('1.1.1.1', 'POST', '/auth/login')).toMatchObject({ allowed: true, limit: 2, remaining: 1 });
    expect(limiter.check('1.1.1.1', 'POST', '/auth/login').remaining).toBe(0);
    expect(limiter.check('1.1.1.1', 'POST', '/auth/login').allowed).toBe(false);
    // GET thường vẫn dùng được: luật auth chỉ áp cho POST login/register/refresh.
    expect(limiter.check('1.1.1.1', 'GET', '/products').allowed).toBe(true);
  });
  it('yêu cầu bị luật riêng chặn không làm cạn hạn mức chung', () => {
    make();
    limiter.check('1.1.1.1', 'POST', '/auth/login');
    limiter.check('1.1.1.1', 'POST', '/auth/login');
    for (let i = 0; i < 20; i++) expect(limiter.check('1.1.1.1', 'POST', '/auth/login').allowed).toBe(false);
    // Chung: 5/phút, mới dùng 2 (hai lần được phép). Còn 3 lần.
    for (let i = 0; i < 3; i++) expect(limiter.check('1.1.1.1', 'GET', '/products').allowed).toBe(true);
    expect(limiter.check('1.1.1.1', 'GET', '/products').allowed).toBe(false);
  });
  it('đăng ký khách, quên và đặt lại mật khẩu cùng chịu luật đăng nhập (dùng chung hạn mức mỗi IP)', () => {
    make();
    expect(limiter.check('1.1.1.1', 'POST', '/auth/register-customer')).toMatchObject({ allowed: true, limit: 2 });
    expect(limiter.check('1.1.1.1', 'POST', '/auth/forgot-password').allowed).toBe(true);
    expect(limiter.check('1.1.1.1', 'POST', '/auth/reset-password').allowed).toBe(false);
    expect(limiter.check('1.1.1.1', 'POST', '/auth/register-customer').allowed).toBe(false);
    expect(limiter.check('2.2.2.2', 'POST', '/auth/register-customer').allowed).toBe(true);
  });

  it('tạo đơn tính luật ghi công khai', () => {
    make();
    for (let i = 0; i < 3; i++) expect(limiter.check('2.2.2.2', 'POST', '/public/orders').allowed).toBe(true);
    expect(limiter.check('2.2.2.2', 'POST', '/public/orders').allowed).toBe(false);
  });
});
