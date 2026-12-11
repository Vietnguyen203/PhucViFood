// Luồng SSE báo chuông thông báo (admin, CTV) tải lại ngay khi có thay đổi, thay cho việc chờ tới lần hỏi định kỳ.
// Dùng fetch thay cho EventSource để gửi token trong header (không đưa token lên URL, tránh lọt vào log).
// Luồng chỉ báo "có thay đổi", không chở dữ liệu; đứt hay hosting không hỗ trợ thì chuông vẫn hỏi định kỳ như cũ.
import { API_BASE } from './api';

/** Tách các sự kiện SSE đã đủ trong bộ đệm; trả tên sự kiện (chỉ sự kiện có dòng data) và phần còn dư. */
export function parseSse(buffer: string): { events: string[]; rest: string } {
  const blocks = buffer.replace(/\r\n?/g, '\n').split('\n\n');
  const rest = blocks.pop() ?? '';
  const events: string[] = [];
  for (const block of blocks) {
    let name = 'message';
    let hasData = false;
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) name = line.slice(6).trim();
      else if (line.startsWith('data:')) hasData = true;
    }
    if (hasData) events.push(name);
  }
  return { events, rest };
}

/** Chờ trước khi nối lại lần thứ n (từ 1): 5, 10, 20, 40 giây rồi giữ 60 giây. */
export const retryDelayMs = (attempt: number): number => Math.min(60_000, 5_000 * 2 ** Math.max(0, attempt - 1));

export interface StreamHandlers {
  /** Luồng đã thông (máy chủ gửi được sự kiện tới trình duyệt). */
  onReady: () => void;
  /** Có thay đổi: tải lại thông báo. */
  onChanged: () => void;
  /** Luồng đứt hoặc không mở được. */
  onDown: () => void;
}

export interface StreamOptions {
  url?: string;
  /** Mở xong mà quá khoảng này chưa nhận "ready" (proxy giữ phản hồi lại) thì coi như không dùng được. */
  readyTimeoutMs?: number;
  /** Số lần thất bại liên tiếp (chưa từng thông) thì thôi, chỉ hỏi định kỳ tới khi tải lại trang. */
  maxFailures?: number;
  fetchImpl?: typeof fetch;
}

/** Mở luồng và tự nối lại khi đứt. Trả hàm dừng. */
export function openNotificationStream(getToken: () => Promise<string | null>, handlers: StreamHandlers, options: StreamOptions = {}): () => void {
  const { url = `${API_BASE}/notifications/stream`, readyTimeoutMs = 10_000, maxFailures = 5, fetchImpl = fetch } = options;
  let stopped = false;
  let ctrl: AbortController | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;

  const run = async (): Promise<void> => {
    if (stopped) return;
    const ac = new AbortController();
    ctrl = ac;
    let ready = false;
    const readyTimer = setTimeout(() => { if (!ready) ac.abort(); }, readyTimeoutMs);
    try {
      const token = await getToken();
      if (!token) throw new Error('chưa đăng nhập');
      const res = await fetchImpl(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' }, signal: ac.signal, cache: 'no-store' });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const parsed = parseSse(buffer + decoder.decode(value, { stream: true }));
        buffer = parsed.rest;
        for (const name of parsed.events) {
          if (name === 'ready' && !ready) { ready = true; failures = 0; clearTimeout(readyTimer); handlers.onReady(); }
          else if (name === 'changed') handlers.onChanged();
        }
      }
    } catch { /* đứt, hết giờ chờ hoặc bị từ chối: xử lý bên dưới */ }
    clearTimeout(readyTimer);
    if (stopped) return;
    handlers.onDown();
    if (!ready) failures += 1;
    if (failures >= maxFailures) return;
    retryTimer = setTimeout(() => void run(), ready ? retryDelayMs(1) : retryDelayMs(failures));
  };

  void run();
  return () => { stopped = true; clearTimeout(retryTimer); ctrl?.abort(); };
}
