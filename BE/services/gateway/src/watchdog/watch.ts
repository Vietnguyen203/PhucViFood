// Luật của bộ theo dõi (watchdog), thuần hàm để dễ kiểm thử: khi nào coi là sập, khi nào báo, nội dung thư.

export type Check = { ok: true } | { ok: false; detail: string };

/** Đọc kết quả GET /api/health/services của gateway: ok khi HTTP 200 và mọi service "up". */
export function summarizeHealth(httpStatus: number | null, body: unknown, error?: string): Check {
  if (httpStatus === null) return { ok: false, detail: `Không gọi được gateway${error ? `: ${error}` : ''}` };
  const data = (body as { data?: { status?: string; services?: Record<string, { status?: string }>; stuckEvents?: number } } | null)?.data;
  const down = Object.entries(data?.services ?? {}).filter(([, s]) => s?.status !== 'up').map(([name]) => name);
  if (httpStatus === 200 && data?.status === 'ok' && down.length === 0) return { ok: true };
  if (down.length) return { ok: false, detail: `Service không phản hồi: ${down.join(', ')}` };
  if (data?.stuckEvents) return { ok: false, detail: `${data.stuckEvents} sự kiện nội bộ gửi lỗi nhiều lần (bảng *_outbox_events, cột last_error): trả hàng, hoa hồng của các đơn đó đang đứng` };
  return { ok: false, detail: `Gateway trả HTTP ${httpStatus}` };
}

export interface WatchState { down: boolean; failures: number; downSince: number | null; detail: string }
export const INITIAL_STATE: WatchState = { down: false, failures: 0, downSince: null, detail: '' };

export interface Alert { kind: 'DOWN' | 'UP'; subject: string; text: string }

const vnTime = (ms: number) => new Date(ms + 7 * 3_600_000).toISOString().replace('T', ' ').slice(0, 16);
const minutes = (ms: number) => Math.max(1, Math.round(ms / 60_000));

/**
 * Một lần kiểm tra. Báo SẬP khi lỗi liên tiếp đủ `threshold` lần (tránh báo nhầm vì một lần chậm),
 * báo HỒI PHỤC ở lần ổn đầu tiên sau khi đã báo sập. Mỗi sự cố chỉ một thư sập và một thư hồi phục.
 */
export function step(state: WatchState, check: Check, now: number, threshold: number): { state: WatchState; alert: Alert | null } {
  if (check.ok) {
    if (!state.down) return { state: INITIAL_STATE, alert: null };
    const since = state.downSince ?? now;
    return {
      state: INITIAL_STATE,
      alert: { kind: 'UP', subject: '[Phúc Vị] Hệ thống đã hoạt động lại', text: `Hệ thống hoạt động lại lúc ${vnTime(now)} (giờ Việt Nam), sau khoảng ${minutes(now - since)} phút gián đoạn.\nLỗi lúc trước: ${state.detail}` },
    };
  }
  const failures = state.failures + 1;
  const downSince = state.downSince ?? now;
  if (state.down || failures < threshold) return { state: { down: state.down, failures, downSince, detail: check.detail }, alert: null };
  return {
    state: { down: true, failures, downSince, detail: check.detail },
    alert: { kind: 'DOWN', subject: '[Phúc Vị] Hệ thống đang gặp sự cố', text: `Từ ${vnTime(downSince)} (giờ Việt Nam) kiểm tra ${failures} lần liên tiếp đều lỗi.\n${check.detail}\n\nXem log: pnpm stack:logs` },
  };
}

/** Bản sao lưu gần nhất (tên dạng yyyymmdd-HHMMSS giờ Việt Nam) đã cũ quá `maxHours` chưa; không có bản nào cũng là cũ. */
export function backupStale(lastOk: string | null, now: number, maxHours = 36): boolean {
  const m = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/.exec((lastOk ?? '').trim());
  if (!m) return true;
  const at = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) - 7 * 3_600_000;
  return now - at > maxHours * 3_600_000;
}
