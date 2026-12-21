import { Inject, Injectable } from '@nestjs/common';
import { callPort, ORDERS_PORT, type OrdersPort } from '@phucvi/shared-library/ports';

const CHUNK = 500; // giới hạn một lần gọi của cổng ordering

/** Gọi ordering (cổng trong app). Lỗi ném DownstreamError để nơi gọi quyết định (job dọn hàng thì bỏ lượt, không trả hàng). */
@Injectable()
export class OrderingClient {
  constructor(@Inject(ORDERS_PORT) private readonly port: OrdersPort) {}

  /** Trong các mã đơn đã cho, tập mã có đơn thật ở ordering. */
  async existingOrderIds(orderIds: string[]): Promise<Set<string>> {
    const existing = new Set<string>();
    for (let i = 0; i < orderIds.length; i += CHUNK) {
      const r = await callPort<{ existing: string[] }>('ordering', () => this.port.existence({ orderIds: orderIds.slice(i, i + CHUNK) }));
      for (const id of r.existing) existing.add(id);
    }
    return existing;
  }
}
