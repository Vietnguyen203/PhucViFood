import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChangeHub, openChangeStream } from '../src/api/change-stream';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('ChangeHub', () => {
  it('báo chung: mọi người nghe nhận, gom nhiều lần báo liền nhau thành một', () => {
    const hub = new ChangeHub();
    const a = vi.fn(); const b = vi.fn();
    hub.subscribe(a); hub.subscribe(b, 'u1');
    hub.ping(); hub.ping();
    vi.advanceTimersByTime(hub.delayMs);
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it('báo theo nhóm: chỉ nhóm đó nhận; nhóm không ai nghe hoặc null thì bỏ qua', () => {
    const hub = new ChangeHub();
    const u1 = vi.fn(); const u2 = vi.fn();
    hub.subscribe(u1, 'u1'); hub.subscribe(u2, 'u2');
    hub.ping('u1'); hub.ping('u3'); hub.ping(null);
    vi.advanceTimersByTime(hub.delayMs);
    expect(u1).toHaveBeenCalledTimes(1);
    expect(u2).not.toHaveBeenCalled();
  });

  it('hủy đăng ký thì giảm số luồng và không nhận nữa; một người nghe lỗi không chặn người khác', () => {
    const hub = new ChangeHub();
    const ok = vi.fn();
    const off = hub.subscribe(() => { throw new Error('hỏng'); }, 'u1');
    hub.subscribe(ok, 'u1');
    expect(hub.size).toBe(2);
    hub.ping('u1');
    vi.advanceTimersByTime(hub.delayMs);
    expect(ok).toHaveBeenCalledTimes(1);
    off(); off();
    expect(hub.size).toBe(1);
  });
});

function fakeRes() {
  const res = Object.assign(new EventEmitter(), {
    statusCode: 0, headers: {} as Record<string, string>, chunks: [] as string[], body: undefined as unknown,
    writeHead(code: number, h: Record<string, string>) { res.statusCode = code; Object.assign(res.headers, h); return res; },
    write(chunk: string) { res.chunks.push(chunk); return true; },
    status(code: number) { res.statusCode = code; return res; },
    set(k: string, v: string) { res.headers[k] = v; return res; },
    json(b: unknown) { res.body = b; return res; },
  });
  return res;
}

describe('openChangeStream', () => {
  it('luồng theo nhóm chỉ nhận tín hiệu của nhóm mình; đóng thì dọn', () => {
    const hub = new ChangeHub();
    const req = new EventEmitter();
    const res = fakeRes();
    openChangeStream(req as never, res as never, hub, { maxStreams: 10, key: 'u1' });
    expect(res.headers['Content-Type']).toContain('text/event-stream');
    hub.ping('u2');
    vi.advanceTimersByTime(hub.delayMs);
    expect(res.chunks.join('')).not.toContain('event: changed');
    hub.ping('u1');
    vi.advanceTimersByTime(hub.delayMs);
    expect(res.chunks.at(-1)).toBe('event: changed\ndata: {}\n\n');
    req.emit('close');
    expect(hub.size).toBe(0);
  });

  it('quá số luồng tối đa thì trả 503', () => {
    const hub = new ChangeHub();
    hub.subscribe(() => {});
    const res = fakeRes();
    openChangeStream(new EventEmitter() as never, res as never, hub, { maxStreams: 1 });
    expect(res.statusCode).toBe(503);
  });
});
