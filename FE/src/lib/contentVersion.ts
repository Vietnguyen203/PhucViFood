import { api } from './api';

/** Hỏi máy chủ phiên bản nội dung bao lâu một lần (ms) khi tab đang mở. */
export const CONTENT_POLL_MS = 8_000;

type Listener = () => void;
const listeners = new Set<Listener>();
let current: string | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let inFlight = false;

async function check(): Promise<void> {
  if (inFlight || (typeof document !== 'undefined' && document.hidden)) return;
  inFlight = true;
  try {
    const { version } = (await api<{ version: string }>('/public/content-version', { timeoutMs: 8_000 })).data;
    const changed = current !== null && version !== current;
    current = version;
    if (changed) for (const l of [...listeners]) l();
  } catch {
    /* mạng chập chờn: lần sau hỏi lại */
  } finally {
    inFlight = false;
  }
}

const onVisible = () => { if (!document.hidden) void check(); };

/**
 * Báo khi nội dung cửa hàng (bài viết, sản phẩm, banner, ô tròn, video...) vừa đổi trên máy chủ. Một vòng hỏi chung cho cả
 * trang, chỉ chạy khi có nơi đăng ký và tab đang mở; quay lại tab thì hỏi ngay. Trả hàm hủy đăng ký.
 */
export function onContentChange(listener: Listener): () => void {
  listeners.add(listener);
  if (!timer && typeof window !== 'undefined') {
    void check();
    timer = setInterval(() => void check(), CONTENT_POLL_MS);
    document.addEventListener('visibilitychange', onVisible);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = null;
      document.removeEventListener('visibilitychange', onVisible);
    }
  };
}
