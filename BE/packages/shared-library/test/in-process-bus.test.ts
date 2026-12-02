import { afterEach, describe, expect, it } from 'vitest';
import type { EventEnvelope } from '../src/contracts/events';
import { InProcessBus, InProcessClient, isInProcessUrl } from '../src/messaging/in-process';

const envelope = (type: string, payload: unknown = { n: 1 }) =>
  ({ id: '0190f000-0000-7000-8000-000000000001', type, source: 'ordering', occurredAt: new Date().toISOString(), version: 1, payload }) as unknown as EventEnvelope;

describe('bus sự kiện trong tiến trình', () => {
  const bus = new InProcessBus();
  afterEach(() => bus.reset());

  it('nhận diện địa chỉ memory://', () => {
    expect(isInProcessUrl('memory://')).toBe(true);
    expect(isInProcessUrl(' MEMORY://local')).toBe(true);
    expect(isInProcessUrl('amqp://guest:guest@localhost:5672')).toBe(false);
  });

  it('chưa mở bus thì publish báo lỗi để relay giữ sự kiện lại outbox', async () => {
    const client = new InProcessClient(bus);
    const got: string[] = [];
    await client.subscribe({ queue: 'q', routingKeys: ['ordering.order.placed'] as never, handler: async (e) => { got.push(e.type); } });
    await expect(client.publish(envelope('ordering.order.placed'))).rejects.toThrow('chưa mở');
    expect(got).toEqual([]);
  });

  it('giao cho mọi queue đăng ký đúng loại, mỗi queue một bản sao', async () => {
    const client = new InProcessClient(bus);
    const a: unknown[] = [];
    const b: unknown[] = [];
    await client.subscribe({ queue: 'a', routingKeys: ['ordering.order.placed'] as never, handler: async (e) => { (e.payload as unknown as { n: number }).n = 99; a.push(e.payload); } });
    await client.subscribe({ queue: 'b', routingKeys: ['ordering.order.placed', 'x.y'] as never, handler: async (e) => { b.push(e.payload); } });
    await client.subscribe({ queue: 'c', routingKeys: ['khac.loai'] as never, handler: async () => { throw new Error('không được gọi'); } });
    bus.open();
    await client.publish(envelope('ordering.order.placed'));
    expect(a).toEqual([{ n: 99 }]);
    expect(b).toEqual([{ n: 1 }]); // không bị queue a sửa
  });

  it('consumer lỗi thì thử lại tại chỗ; hết lượt thì publish báo lỗi (relay gửi lại sau)', async () => {
    const client = new InProcessClient(bus);
    let calls = 0;
    await client.subscribe({ queue: 'flaky', routingKeys: ['t'] as never, maxAttempts: 3, retryDelayMs: 1, handler: async () => { calls++; if (calls < 3) throw new Error('tạm lỗi'); } });
    let always = 0;
    bus.open();
    await client.publish(envelope('t'));
    expect(calls).toBe(3);

    await client.subscribe({ queue: 'broken', routingKeys: ['u'] as never, maxAttempts: 2, retryDelayMs: 1, handler: async () => { always++; throw new Error('hỏng'); } });
    await expect(client.publish(envelope('u'))).rejects.toThrow('broken: hỏng');
    expect(always).toBe(2);
  });

  it('không cho hai consumer trùng tên queue', async () => {
    bus.add({ queue: 'q', routingKeys: [], handler: async () => {} });
    expect(() => bus.add({ queue: 'q', routingKeys: [], handler: async () => {} })).toThrow('đã được đăng ký');
  });
});
