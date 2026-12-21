import { Global, Inject, Injectable, Module } from '@nestjs/common';
import { AppException } from '@phucvi/shared-library/api';
import { OrderStatusCode } from '@phucvi/shared-library/contracts';
import { ORDERS_PORT, validated, type OrdersPort } from '@phucvi/shared-library/ports';
import { isUuid } from '@phucvi/shared-library/utils';
import { PrismaService } from '../prisma/prisma.service';
import { OrderStatsService } from './order-stats.service';
import { OrderExistenceRequestDto, OrderStatsRequestDto, TeamRevenueRequestDto } from './port-dto';

/** Cổng ordering cho module khác (thay API /internal/orders, /internal/customers, /internal/affiliates trước đây). */
@Injectable()
export class OrdersPortImpl implements OrdersPort {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(OrderStatsService) private readonly stats: OrderStatsService,
  ) {}

  /**
   * Trong các mã đơn đã cho, mã nào có đơn thật. Catalog dùng để phát hiện hàng đã giữ cho đơn không bao giờ được tạo
   * (lỗi giữa lúc giữ hàng và lúc tạo đơn) rồi trả hàng về kho.
   */
  async existence(body: { orderIds: string[] }) {
    const dto = await validated(OrderExistenceRequestDto, body);
    const rows = await this.prisma.order.findMany({ where: { id: { in: [...new Set(dto.orderIds)] } }, select: { id: true } });
    return { existing: rows.map((r) => r.id) };
  }

  /** Thống kê đơn hợp lệ theo khách: số đơn, tổng chi, đơn gần nhất. Khách chưa có đơn không có trong kết quả. */
  async customerOrderStats(body: { customerIds: string[] }) {
    const dto = await validated(OrderStatsRequestDto, body);
    return { stats: await this.stats.statsFor([...new Set(dto.customerIds)]) };
  }

  async recentOrders(customerId: string, limit: number) {
    if (!isUuid(customerId)) throw AppException.validation([{ field: 'customerId', messages: ['customerId phải là UUID'] }]);
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw AppException.validation([{ field: 'limit', messages: ['limit là số nguyên từ 1 đến 50'] }]);
    return this.stats.recentOrders(customerId, limit);
  }

  /**
   * Doanh thu từng kỳ: đơn qua team đã HOÀN TẤT (ngày hoàn tất theo giờ Việt Nam nằm trong kỳ), không tính đơn tự mua.
   * Doanh thu = tiền hàng sau giảm giá, không gồm phí ship (cùng cơ sở với hoa hồng CTV). Đơn hủy / hoàn trả không ở trạng thái hoàn tất nên không tính.
   */
  async teamRevenue(body: { periods: Array<{ key: string; affiliateId: string; from: string; to: string }> }) {
    const dto = await validated(TeamRevenueRequestDto, body);
    const results = await Promise.all(dto.periods.map(async (p) => {
      const start = new Date(`${p.from}T00:00:00+07:00`);
      const end = new Date(new Date(`${p.to}T00:00:00+07:00`).getTime() + 86_400_000);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
        throw AppException.validation([{ field: 'periods', messages: [`Khoảng ngày của kỳ ${p.key} không hợp lệ`] }]);
      }
      const rows = await this.prisma.$queryRawUnsafe<Array<{ orders: bigint; revenue: bigint | null }>>(
        `SELECT COUNT(*) AS orders, CAST(SUM(subtotal_amount - discount_amount) AS SIGNED) AS revenue
           FROM orders
          WHERE affiliate_id = ? AND status = ? AND is_self_purchase = false
            AND completed_at >= ? AND completed_at < ?`,
        p.affiliateId, OrderStatusCode.COMPLETED, start, end,
      );
      return { key: p.key, orders: Number(rows[0]?.orders ?? 0), revenue: Number(rows[0]?.revenue ?? 0) };
    }));
    return { results };
  }
}

/** Đăng ký cổng ordering cho cả app. */
@Global()
@Module({ providers: [OrderStatsService, OrdersPortImpl, { provide: ORDERS_PORT, useExisting: OrdersPortImpl }], exports: [ORDERS_PORT] })
export class OrdersPortModule {}
