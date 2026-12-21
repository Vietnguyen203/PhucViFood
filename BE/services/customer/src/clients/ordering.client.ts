import { Inject, Injectable } from '@nestjs/common';
import { AppException } from '@phucvi/shared-library/api';
import { callPort, ORDERS_PORT, type OrdersPort } from '@phucvi/shared-library/ports';
import type { CustomerOrderStats } from '@phucvi/shared-library/utils';

export interface RecentOrder { id: string; code: string; status: string; totalAmount: number; placedAt: string }

const CHUNK = 500; // giới hạn một lần gọi của ordering

/** Gọi ordering (cổng trong app) để lấy thống kê đơn theo khách. */
@Injectable()
export class OrderingClient {
  constructor(@Inject(ORDERS_PORT) private readonly port: OrdersPort) {}

  /** Thống kê theo khách. Khách không có đơn hợp lệ không có trong Map (nghĩa là 0 đơn). Lỗi thì ném DownstreamError. */
  async orderStats(customerIds: string[]): Promise<Map<string, CustomerOrderStats>> {
    const out = new Map<string, CustomerOrderStats>();
    const chunks: string[][] = [];
    for (let i = 0; i < customerIds.length; i += CHUNK) chunks.push(customerIds.slice(i, i + CHUNK));
    const results = await Promise.all(chunks.map((ids) =>
      callPort<{ stats: Array<{ customerId: string; validOrders: number; totalSpent: number; lastOrderAt: string }> }>('ordering', () => this.port.customerOrderStats({ customerIds: ids }))));
    for (const r of results) {
      for (const s of r.stats) out.set(s.customerId, { validOrders: s.validOrders, totalSpent: s.totalSpent, lastOrderAt: new Date(s.lastOrderAt) });
    }
    return out;
  }

  recentOrders(customerId: string, limit = 10): Promise<RecentOrder[]> {
    return callPort<RecentOrder[]>('ordering', () => this.port.recentOrders(customerId, limit));
  }
}

export const statsUnavailable = () => AppException.unavailable('Không lấy được thống kê đơn hàng, vui lòng thử lại');
