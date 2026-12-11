import type { Request, Response } from 'express';

/** Gom các lần ghi liền nhau (một thao tác kéo theo vài lần ghi) thành một lần báo, chậm nhất sau khoảng này. */
export const CHANGE_PING_DELAY_MS = 500;
/** Gửi dòng giữ kết nối định kỳ, ngắn hơn thời gian chờ của gateway (PROXY_TIMEOUT_MS, mặc định 30 giây) và của hosting. */
export const CHANGE_STREAM_HEARTBEAT_MS = 15_000;
/** Đệm đầu luồng: vài proxy (LiteSpeed...) giữ phản hồi lại tới khi đủ vài KB mới gửi đi. */
const PADDING = `:${' '.repeat(2048)}\n\n`;
/** Nhóm "mọi người nghe" (không chia theo tài khoản). */
const ALL = '*';

/**
 * Bộ phát tín hiệu "có thay đổi" cho chuông thông báo đang mở luồng SSE, chạy trong bộ nhớ của tiến trình.
 * Chỉ báo là có thay đổi, không kèm dữ liệu: trình duyệt nhận tín hiệu rồi tự tải lại qua API thường (đã kiểm quyền),
 * nên luồng không làm lộ dữ liệu của ai cho ai.
 * Người nghe có thể đăng ký theo nhóm (vd id tài khoản khách) để chỉ nhận tín hiệu của mình.
 */
export class ChangeHub {
  /** Đổi được trong test. */
  delayMs = CHANGE_PING_DELAY_MS;
  private readonly groups = new Map<string, Set<() => void>>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private count = 0;

  /** Số luồng đang mở. */
  get size(): number {
    return this.count;
  }

  /** Đăng ký nhận tín hiệu (của một nhóm, mặc định mọi tín hiệu chung); trả hàm hủy đăng ký. */
  subscribe(listener: () => void, key: string = ALL): () => void {
    let set = this.groups.get(key);
    if (!set) this.groups.set(key, (set = new Set()));
    if (!set.has(listener)) { set.add(listener); this.count++; }
    return () => {
      const s = this.groups.get(key);
      if (!s?.delete(listener)) return;
      this.count--;
      if (s.size === 0) this.groups.delete(key);
    };
  }

  /**
   * Báo có thay đổi: không truyền nhóm thì báo mọi người nghe, truyền nhóm thì chỉ báo nhóm đó (null/rỗng: bỏ qua).
   * Gọi nhiều lần trong khoảng delayMs thì chỉ báo một lần.
   */
  ping(key?: string | null): void {
    if (key === null || key === '') return;
    const k = key ?? ALL;
    if (this.timers.has(k) || (k === ALL ? this.count === 0 : !this.groups.has(k))) return;
    const timer = setTimeout(() => {
      this.timers.delete(k);
      const targets = k === ALL ? [...this.groups.values()].flatMap((s) => [...s]) : [...(this.groups.get(k) ?? [])];
      for (const listener of targets) {
        try { listener(); } catch { /* một luồng hỏng không ảnh hưởng luồng khác */ }
      }
    }, this.delayMs);
    timer.unref?.();
    this.timers.set(k, timer);
  }

  /** Dọn khi tắt service. */
  clear(): void {
    for (const t of this.timers.values()) clearTimeout(t);
    this.timers.clear();
    this.groups.clear();
    this.count = 0;
  }
}

/**
 * Mở một luồng SSE nghe `hub` (nhóm `key` nếu có): đệm đầu luồng, báo `ready`, đẩy `changed` khi có tín hiệu,
 * giữ kết nối mỗi `heartbeatMs`, trình duyệt đóng thì dọn. Quá `maxStreams` luồng thì trả 503 (trình duyệt tự quay về hỏi định kỳ).
 */
export function openChangeStream(
  req: Request, res: Response, hub: ChangeHub,
  opts: { maxStreams: number; key?: string; heartbeatMs?: number },
): void {
  if (hub.size >= opts.maxStreams) {
    res.status(503).set('Retry-After', '30').json({ success: false, error: { code: 'SERVICE_UNAVAILABLE', message: 'Quá nhiều kết nối, vui lòng thử lại sau' } });
    return;
  }
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    'X-Accel-Buffering': 'no',
  });
  res.write(`${PADDING}retry: 5000\nevent: ready\ndata: {}\n\n`);
  const off = hub.subscribe(() => { res.write('event: changed\ndata: {}\n\n'); }, opts.key);
  const beat = setInterval(() => { res.write(': ping\n\n'); }, opts.heartbeatMs ?? CHANGE_STREAM_HEARTBEAT_MS);
  beat.unref?.();
  const close = () => { clearInterval(beat); off(); };
  req.on('close', close);
  res.on('error', close);
}
