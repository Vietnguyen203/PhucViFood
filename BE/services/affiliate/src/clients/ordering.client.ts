import { Inject, Injectable } from '@nestjs/common';
import { callPort, ORDERS_PORT, type OrdersPort } from '@phucvi/shared-library/ports';

export interface TeamRevenueQuery { key: string; affiliateId: string; from: string; to: string }
export interface TeamRevenue { orders: number; revenue: number }

const CHUNK = 100; // giới hạn một lần gọi của ordering

/** Gọi ordering (cổng trong app) để tính doanh thu kỳ của Team Kinh Doanh. */
@Injectable()
export class OrderingClient {
  constructor(@Inject(ORDERS_PORT) private readonly port: OrdersPort) {}

  /** Doanh thu đơn hoàn tất theo từng kỳ (khóa = `key`). Lỗi thì ném DownstreamError. */
  async teamRevenue(periods: TeamRevenueQuery[]): Promise<Map<string, TeamRevenue>> {
    const out = new Map<string, TeamRevenue>();
    for (let i = 0; i < periods.length; i += CHUNK) {
      const r = await callPort<{ results: Array<{ key: string } & TeamRevenue> }>('ordering', () => this.port.teamRevenue({ periods: periods.slice(i, i + CHUNK) }));
      for (const x of r.results) out.set(x.key, { orders: x.orders, revenue: x.revenue });
    }
    return out;
  }
}
