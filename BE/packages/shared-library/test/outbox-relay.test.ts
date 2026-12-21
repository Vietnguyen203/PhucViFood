import { afterEach, describe, expect, it, vi } from 'vitest';
import { OutboxRelay, outboxPollIntervalFromEnv, type RawExecutor, type TransactionalClient } from '../src/messaging';

/** Client giả: đếm số lượt quét outbox; outbox luôn trống (không có sự kiện để gửi). */
function fakeClient() {
  const scans = { count: 0 };
  const tx: RawExecutor = {
    $queryRawUnsafe: (async () => { scans.count++; return []; }) as RawExecutor['$queryRawUnsafe'],
    $executeRawUnsafe: (async () => 0) as RawExecutor['$executeRawUnsafe'],
  };
  const client = { ...tx, $transaction: async <R>(fn: (t: RawExecutor) => Promise<R>) => fn(tx) } as TransactionalClient;
  return { client, scans };
}
const publisher = { publish: async () => undefined };

describe('relay outbox quét thưa, quét sớm khi có sự kiện mới', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('không có tín hiệu thì chỉ quét lúc khởi động và theo lượt dự phòng', async () => {
    vi.useFakeTimers();
    const { client, scans } = fakeClient();
    const relay = new OutboxRelay(client, { schema: 's' }, publisher, { pollIntervalMs: 1_800_000 });
    relay.start();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(scans.count).toBe(1);
    await vi.advanceTimersByTimeAsync(20 * 60_000);
    expect(scans.count).toBe(2);
    await relay.stop();
  });

  it('kick: quét sau 300ms và quét lại sau 3 giây', async () => {
    vi.useFakeTimers();
    const { client, scans } = fakeClient();
    const relay = new OutboxRelay(client, { schema: 's' }, publisher, { pollIntervalMs: 1_800_000 });
    relay.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(scans.count).toBe(1);
    relay.kick();
    await vi.advanceTimersByTimeAsync(300);
    expect(scans.count).toBe(2);
    await vi.advanceTimersByTimeAsync(2_700);
    expect(scans.count).toBe(3);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(scans.count).toBe(3);
    await relay.stop();
  });

  it('kick khi relay đã dừng thì không quét', async () => {
    vi.useFakeTimers();
    const { client, scans } = fakeClient();
    const relay = new OutboxRelay(client, { schema: 's' }, publisher);
    relay.kick();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(scans.count).toBe(0);
  });

  it('lượt dự phòng đọc từ OUTBOX_POLL_INTERVAL_MS, mặc định 30 phút, giá trị sai dùng mặc định', () => {
    expect(outboxPollIntervalFromEnv({})).toBe(1_800_000);
    expect(outboxPollIntervalFromEnv({ OUTBOX_POLL_INTERVAL_MS: '5000' })).toBe(5000);
    expect(outboxPollIntervalFromEnv({ OUTBOX_POLL_INTERVAL_MS: 'abc' })).toBe(1_800_000);
    expect(outboxPollIntervalFromEnv({ OUTBOX_POLL_INTERVAL_MS: '10' })).toBe(1_800_000);
  });
});
