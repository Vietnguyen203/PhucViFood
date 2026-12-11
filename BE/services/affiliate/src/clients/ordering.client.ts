import { Inject, Injectable, Logger } from '@nestjs/common';
import { callDownstream, createDownstreamTarget, type DownstreamTarget } from '@phucvi/shared-library/http';
import { APP_CONFIG, AppConfig } from '../config/app-config';

export interface TeamRevenueQuery { key: string; affiliateId: string; from: string; to: string }
export interface TeamRevenue { orders: number; revenue: number }

const CHUNK = 100; // giới hạn một lần gọi của ordering

/** Gọi ordering (API nội bộ) để tính doanh thu kỳ của Team Kinh Doanh. */
@Injectable()
export class OrderingClient {
  private readonly target: DownstreamTarget;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.target = createDownstreamTarget(
      { service: 'ordering', baseUrl: config.orderingUrl, internalKey: config.internalApiKey, timeoutMs: config.downstreamTimeoutMs },
      config.downstreamResilience,
      new Logger(OrderingClient.name),
    );
  }

  /** Doanh thu đơn hoàn tất theo từng kỳ (khóa = `key`). Lỗi thì ném DownstreamError. */
  async teamRevenue(periods: TeamRevenueQuery[]): Promise<Map<string, TeamRevenue>> {
    const out = new Map<string, TeamRevenue>();
    for (let i = 0; i < periods.length; i += CHUNK) {
      const r = await callDownstream<{ results: Array<{ key: string } & TeamRevenue> }>(
        this.target, 'POST', '/internal/affiliates/team-revenue', { periods: periods.slice(i, i + CHUNK) }, { idempotent: true }); // chỉ đọc
      for (const x of r.results) out.set(x.key, { orders: x.orders, revenue: x.revenue });
    }
    return out;
  }
}
