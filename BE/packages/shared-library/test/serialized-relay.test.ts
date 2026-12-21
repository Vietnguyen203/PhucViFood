import { describe, expect, it } from 'vitest';
import { serialized } from '../src/messaging/messaging.module';
import type { TransactionalClient } from '../src/messaging/sql';

describe('serialized: relay trong tiến trình mở transaction lần lượt', () => {
  it('không có hai transaction chạy cùng lúc, lỗi của lượt trước không chặn lượt sau', async () => {
    let active = 0;
    let maxActive = 0;
    const base = {
      $transaction: async <R>(fn: (tx: never) => Promise<R>) => {
        active++; maxActive = Math.max(maxActive, active);
        try { await new Promise((r) => setTimeout(r, 5)); return await fn(undefined as never); } finally { active--; }
      },
    } as unknown as TransactionalClient;
    const client = serialized(base);
    const results = await Promise.allSettled([
      client.$transaction(async () => 1),
      client.$transaction(async () => { throw new Error('x'); }),
      client.$transaction(async () => 3),
    ]);
    expect(maxActive).toBe(1);
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected', 'fulfilled']);
  });
});
