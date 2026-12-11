import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';
import { NotificationHub } from '../../src/notifications/notification-hub';
import { HEARTBEAT_MS, MAX_STREAMS, NotificationsController } from '../../src/notifications/notifications.controller';
import { NotifyOnWriteInterceptor } from '../../src/notifications/notify-on-write.interceptor';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('NotificationHub', () => {
  it('gom nhiều lần báo liền nhau thành một', () => {
    const hub = new NotificationHub();
    const fn = vi.fn();
    hub.subscribe(fn);
    hub.ping(); hub.ping(); hub.ping();
    vi.advanceTimersByTime(hub.delayMs);
    expect(fn).toHaveBeenCalledTimes(1);
    hub.ping();
    vi.advanceTimersByTime(hub.delayMs);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('hủy đăng ký thì không nhận nữa; một luồng lỗi không chặn luồng khác', () => {
    const hub = new NotificationHub();
    const bad = vi.fn(() => { throw new Error('hỏng'); });
    const good = vi.fn();
    const off = hub.subscribe(bad);
    hub.subscribe(good);
    hub.ping();
    vi.advanceTimersByTime(hub.delayMs);
    expect(good).toHaveBeenCalledTimes(1);
    off();
    expect(hub.size).toBe(1);
    hub.ping();
    vi.advanceTimersByTime(hub.delayMs);
    expect(bad).toHaveBeenCalledTimes(1);
  });
});

describe('NotifyOnWriteInterceptor', () => {
  const ctx = (method: string) => ({ switchToHttp: () => ({ getRequest: () => ({ method }) }) }) as never;

  it('chỉ báo sau yêu cầu ghi đã xong', () => {
    const hub = new NotificationHub();
    const ping = vi.spyOn(hub, 'ping');
    const it = new NotifyOnWriteInterceptor(hub);
    it.intercept(ctx('GET'), { handle: () => of(1) }).subscribe();
    expect(ping).not.toHaveBeenCalled();
    it.intercept(ctx('POST'), { handle: () => of(1) }).subscribe();
    expect(ping).toHaveBeenCalledTimes(1);
  });
});

/** Phản hồi giả: ghi lại những gì đã gửi. */
function fakeRes() {
  const res = Object.assign(new EventEmitter(), {
    chunks: [] as string[], statusCode: 0, headers: {} as Record<string, string>, body: undefined as unknown,
    writeHead(code: number, h: Record<string, string>) { res.statusCode = code; Object.assign(res.headers, h); return res; },
    write(chunk: string) { res.chunks.push(chunk); return true; },
    status(code: number) { res.statusCode = code; return res; },
    set(k: string, v: string) { res.headers[k] = v; return res; },
    json(b: unknown) { res.body = b; return res; },
  });
  return res;
}

describe('NotificationsController', () => {
  it('mở luồng: báo sẵn sàng, đẩy tín hiệu, giữ kết nối, đóng thì dọn', () => {
    const hub = new NotificationHub();
    const req = new EventEmitter();
    const res = fakeRes();
    new NotificationsController(hub).stream(req as never, res as never);
    expect(res.statusCode).toBe(200);
    expect(res.headers['Content-Type']).toContain('text/event-stream');
    expect(res.chunks.join('')).toContain('event: ready');
    hub.ping();
    vi.advanceTimersByTime(hub.delayMs);
    expect(res.chunks.at(-1)).toBe('event: changed\ndata: {}\n\n');
    vi.advanceTimersByTime(HEARTBEAT_MS);
    expect(res.chunks.at(-1)).toBe(': ping\n\n');
    req.emit('close');
    expect(hub.size).toBe(0);
  });

  it('quá số luồng tối đa thì trả 503', () => {
    const hub = new NotificationHub();
    for (let i = 0; i < MAX_STREAMS; i++) hub.subscribe(() => {});
    const res = fakeRes();
    new NotificationsController(hub).stream(new EventEmitter() as never, res as never);
    expect(res.statusCode).toBe(503);
    expect(hub.size).toBe(MAX_STREAMS);
  });
});
