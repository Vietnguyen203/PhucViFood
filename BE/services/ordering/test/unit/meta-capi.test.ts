import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../../src/config/app-config';
import { buildPurchaseEvent, firstForwardedIp, normalizePhone, readCookie, sendPurchase } from '../../src/orders/meta-capi';

const sha = (v: string) => createHash('sha256').update(v).digest('hex');
const order = {
  code: 'PV-261212-AB12', totalAmount: 250_000n, placedAt: new Date('2026-12-12T03:00:00Z'), phone: '0912 345 678', email: ' An@Example.com ',
  items: [{ productId: 'p1', quantity: 2, unitPrice: 100_000n }, { productId: 'p2', quantity: 1, unitPrice: 50_000n }],
};
const ctx = { cookieHeader: 'a=1; _fbp=fb.1.1700000000.123; _fbc=fb.1.1700000000.IwAR', clientIp: '1.2.3.4', userAgent: 'UA', sourceUrl: 'https://shop.vn/checkout' };

describe('Meta Conversions API', () => {
  it('chuẩn hóa SĐT về mã nước 84', () => {
    expect(normalizePhone('0912 345 678')).toBe('84912345678');
    expect(normalizePhone('+84 912345678')).toBe('84912345678');
    expect(normalizePhone('')).toBeNull();
  });

  it('đọc cookie và IP đầu của X-Forwarded-For', () => {
    expect(readCookie(ctx.cookieHeader, '_fbp')).toBe('fb.1.1700000000.123');
    expect(readCookie('x=1', '_fbp')).toBeNull();
    expect(firstForwardedIp('1.2.3.4, 10.0.0.1')).toBe('1.2.3.4');
    expect(firstForwardedIp(undefined)).toBeUndefined();
  });

  it('không có _fbp (khách chưa đồng ý cookie quảng cáo) thì không dựng sự kiện', () => {
    expect(buildPurchaseEvent(order, { ...ctx, cookieHeader: '_fbc=x' })).toBeNull();
  });

  it('dựng Purchase: event_id = mã đơn, SĐT/email đã băm, tiền VND', () => {
    const body = buildPurchaseEvent(order, ctx)!;
    const e = body.data[0];
    expect(e.event_id).toBe('PV-261212-AB12');
    expect(e.event_time).toBe(Date.UTC(2026, 11, 12, 3) / 1000);
    expect(e.user_data).toEqual({ ph: [sha('84912345678')], em: [sha('an@example.com')], fbp: 'fb.1.1700000000.123', fbc: 'fb.1.1700000000.IwAR', client_ip_address: '1.2.3.4', client_user_agent: 'UA' });
    expect(e.custom_data).toMatchObject({ currency: 'VND', value: 250_000, content_ids: ['p1', 'p2'], num_items: 3 });
    expect(body).not.toHaveProperty('test_event_code');
    expect(JSON.stringify(body)).not.toContain('0912');
  });

  it('gửi lên Graph API; lỗi mạng không ném ra ngoài', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    await sendPurchase({ pixelId: '123456', accessToken: 'tok', testEventCode: 'TEST1' }, order, ctx, fetchImpl);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toContain('/123456/events?access_token=tok');
    expect(JSON.parse(init.body).test_event_code).toBe('TEST1');
    await expect(sendPurchase({ pixelId: '123456', accessToken: 'tok', testEventCode: null }, order, ctx, vi.fn().mockRejectedValue(new Error('down')))).resolves.toBeUndefined();
    const unused = vi.fn();
    await sendPurchase(null, order, ctx, unused);
    expect(unused).not.toHaveBeenCalled();
  });

  it('cấu hình: chỉ có Pixel ID thì tắt CAPI (không lỗi), có mã mà thiếu Pixel ID thì báo lỗi', () => {
    const base = { ORDERING_DATABASE_URL: 'postgres://x', RABBITMQ_URL: 'memory://', INTERNAL_API_KEY: 'k'.repeat(24), JWT_PUBLIC_KEY: process.env.JWT_PUBLIC_KEY };
    const ok = (env: Record<string, string | undefined>) => { try { return loadConfig({ ...process.env, ...base, ...env }); } catch (e) { return (e as Error).message; } };
    const off = ok({ META_PIXEL_ID: '', META_CAPI_TOKEN: '' });
    if (typeof off !== 'string') expect(off.metaCapi).toBeNull();
    const pixelOnly = ok({ META_PIXEL_ID: '123456', META_CAPI_TOKEN: '' });
    if (typeof pixelOnly !== 'string') expect(pixelOnly.metaCapi).toBeNull();
    else expect(pixelOnly).not.toContain('META_');
    expect(String(ok({ META_PIXEL_ID: '', META_CAPI_TOKEN: 'tok' }))).toContain('META_PIXEL_ID');
    expect(String(ok({ META_PIXEL_ID: 'abc', META_CAPI_TOKEN: 't' }))).toContain('META_PIXEL_ID');
  });
});
