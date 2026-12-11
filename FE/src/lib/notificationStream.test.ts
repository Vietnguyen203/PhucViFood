import { afterEach, describe, expect, it, vi } from 'vitest';
import { openNotificationStream, parseSse, retryDelayMs } from './notificationStream';

describe('parseSse', () => {
  it('tách sự kiện đủ, bỏ dòng chú thích, giữ phần dư', () => {
    const r = parseSse(':pad\n\nretry: 5000\nevent: ready\ndata: {}\n\n: ping\n\nevent: changed\ndata: {}\n\nevent: chan');
    expect(r.events).toEqual(['ready', 'changed']);
    expect(r.rest).toBe('event: chan');
  });
  it('hiểu xuống dòng kiểu \\r\\n', () => {
    expect(parseSse('event: changed\r\ndata: {}\r\n\r\n').events).toEqual(['changed']);
  });
});

describe('retryDelayMs', () => {
  it('tăng dần, tối đa 60 giây', () => {
    expect([1, 2, 3, 4, 5, 9].map(retryDelayMs)).toEqual([5000, 10000, 20000, 40000, 60000, 60000]);
  });
});

/** Phản hồi giả: đẩy từng đoạn chữ vào luồng. */
function streamResponse() {
  let push!: (s: string) => void;
  let end!: () => void;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      const enc = new TextEncoder();
      push = (s) => c.enqueue(enc.encode(s));
      end = () => c.close();
    },
  });
  return { res: new Response(body, { status: 200 }), push: (s: string) => push(s), end: () => end() };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('openNotificationStream', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('gửi token trong header, báo sẵn sàng và có thay đổi, đứt thì báo', async () => {
    const s = streamResponse();
    const fetchImpl = vi.fn(async () => s.res);
    const h = { onReady: vi.fn(), onChanged: vi.fn(), onDown: vi.fn() };
    const stop = openNotificationStream(async () => 'tok', h, { url: '/api/notifications/stream', fetchImpl: fetchImpl as never });
    await flush();
    const init = (fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    s.push('event: ready\ndata: {}\n\nevent: chan');
    await flush();
    expect(h.onReady).toHaveBeenCalledTimes(1);
    s.push('ged\ndata: {}\n\n');
    await flush();
    expect(h.onChanged).toHaveBeenCalledTimes(1);
    s.end();
    await flush(); await flush();
    expect(h.onDown).toHaveBeenCalledTimes(1);
    stop();
  });

  it('thất bại liên tiếp đủ số lần thì thôi nối lại', async () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn(async () => new Response(null, { status: 503 }));
    const h = { onReady: vi.fn(), onChanged: vi.fn(), onDown: vi.fn() };
    const stop = openNotificationStream(async () => 'tok', h, { fetchImpl: fetchImpl as never, maxFailures: 2 });
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(retryDelayMs(1));
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(h.onDown).toHaveBeenCalledTimes(2);
    stop();
  });
});
