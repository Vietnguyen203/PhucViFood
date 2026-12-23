import { describe, expect, it } from 'vitest';
import { backupStale, INITIAL_STATE, step, summarizeHealth, type Check, type WatchState } from '../../src/watchdog/watch';

const okBody = { data: { status: 'ok', services: { user: { status: 'up' }, catalog: { status: 'up' } } } };

describe('đọc kết quả sức khỏe', () => {
  it('mọi service up và HTTP 200 là ổn', () => {
    expect(summarizeHealth(200, okBody)).toEqual({ ok: true });
  });
  it('nêu tên service không phản hồi', () => {
    const r = summarizeHealth(503, { data: { status: 'degraded', services: { user: { status: 'up' }, catalog: { status: 'down' }, ordering: { status: 'down' } } } });
    expect(r).toEqual({ ok: false, detail: 'Service không phản hồi: catalog, ordering' });
  });
  it('có sự kiện outbox kẹt thì báo lỗi kèm số lượng', () => {
    const r = summarizeHealth(503, { data: { status: 'degraded', services: { user: { status: 'up' } }, stuckEvents: 2 } });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.detail).toMatch(/^2 sự kiện nội bộ/);
  });
  it('không gọi được gateway hoặc thân lạ', () => {
    expect(summarizeHealth(null, null, 'ECONNREFUSED')).toEqual({ ok: false, detail: 'Không gọi được gateway: ECONNREFUSED' });
    expect(summarizeHealth(502, 'Bad Gateway')).toEqual({ ok: false, detail: 'Gateway trả HTTP 502' });
    expect(summarizeHealth(200, { data: { status: 'ok' } })).toEqual({ ok: true });
  });
});

describe('khi nào báo động', () => {
  const fail: Check = { ok: false, detail: 'Service không phản hồi: catalog' };
  const ok: Check = { ok: true };
  const run = (checks: Check[], threshold = 3) => {
    let s: WatchState = INITIAL_STATE;
    const alerts: string[] = [];
    checks.forEach((c, i) => { const r = step(s, c, 1_000_000 + i * 60_000, threshold); s = r.state; if (r.alert) alerts.push(r.alert.kind); });
    return { alerts, state: s };
  };
  it('lỗi lẻ tẻ dưới ngưỡng thì không báo', () => {
    expect(run([fail, fail, ok, fail, ok]).alerts).toEqual([]);
  });
  it('đủ ngưỡng lỗi liên tiếp thì báo sập đúng một lần, hồi phục báo một lần', () => {
    expect(run([fail, fail, fail, fail, fail, ok, ok]).alerts).toEqual(['DOWN', 'UP']);
  });
  it('hai sự cố tách biệt thì hai cặp thư', () => {
    expect(run([fail, fail, fail, ok, fail, fail, fail, ok]).alerts).toEqual(['DOWN', 'UP', 'DOWN', 'UP']);
  });
  it('thư sập có giờ bắt đầu và lý do; thư hồi phục có thời gian gián đoạn', () => {
    let s = INITIAL_STATE;
    let down = null; let up = null;
    for (let i = 0; i < 3; i++) { const r = step(s, fail, Date.UTC(2026, 11, 1, 3, i), 3); s = r.state; down = r.alert ?? down; }
    const r = step(s, ok, Date.UTC(2026, 11, 1, 3, 12), 3);
    up = r.alert;
    expect(down?.text).toContain('2026-12-01 10:00');
    expect(down?.text).toContain('catalog');
    expect(up?.text).toContain('12 phút');
    expect(r.state).toEqual(INITIAL_STATE);
  });
});

describe('sao lưu quá hạn', () => {
  const now = Date.UTC(2026, 11, 2, 3, 0); // 10:00 ngày 2/12 giờ VN
  it('bản trong 36 giờ là còn mới', () => {
    expect(backupStale('20261201-020000', now)).toBe(false); // 32 giờ trước
  });
  it('quá 36 giờ, không có bản, hoặc tên lạ là cũ', () => {
    expect(backupStale('20261130-200000', now)).toBe(true);
    expect(backupStale(null, now)).toBe(true);
    expect(backupStale('abc', now)).toBe(true);
    expect(backupStale('20261201-020000\n', now)).toBe(false);
  });
});
