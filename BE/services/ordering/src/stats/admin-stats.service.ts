import { Inject, Injectable } from '@nestjs/common';
import { parseVnDateRange } from '@phucvi/shared-library/api';
import { AttributionSourceCode, OrderStatusCodec, PaymentMethodCodec, PaymentStatusCodec } from '@phucvi/shared-library/contracts';
import { ORDER_STATUSES_EXCLUDED_FROM_STATS, toSafeNumber } from '@phucvi/shared-library/utils';
import { PrismaService } from '../prisma/prisma.service';

const DAY_MS = 86_400_000;
const VN_OFFSET_MS = 7 * 3_600_000; // Việt Nam UTC+7, không có giờ mùa hè
/** Số ngày trong biểu đồ doanh thu theo ngày. */
export const DAILY_DAYS = 14;

/** 00:00 giờ Việt Nam của ngày chứa `now`, trả về dưới dạng thời điểm UTC. */
export function startOfVnDay(now: Date): Date {
  return new Date(Math.floor((now.getTime() + VN_OFFSET_MS) / DAY_MS) * DAY_MS - VN_OFFSET_MS);
}

/** Ngày (yyyy-mm-dd, giờ Việt Nam) của một thời điểm. */
export function vnDateKey(at: Date): string {
  return new Date(at.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);
}

/** Ngày giờ Việt Nam của một cột giờ UTC trong SQL (độ lệch cố định, hosting có thể chưa nạp bảng múi giờ). */
export const vnTime = (col: string) => `CONVERT_TZ(${col}, '+00:00', '+07:00')`;

/** Danh sách mã số nguyên ghép thẳng vào SQL (vd NOT IN (...)); chỉ nhận số nguyên nên không bị chèn SQL. */
export function sqlIntList(codes: readonly number[]): string {
  if (!codes.length || !codes.every(Number.isInteger)) throw new Error('Danh sách mã phải là số nguyên, không rỗng');
  return codes.join(', ');
}

interface Window { orders: number; revenue: number }

/** Số ngày tối đa của một báo cáo theo khoảng ngày. */
export const REPORT_MAX_DAYS = 366;

/**
 * Số liệu tổng quan cho admin. "Doanh thu" = tổng tiền (gồm phí ship) các đơn hợp lệ, tức không ở trạng thái CANCELLED hoặc RETURNED
 * (cùng định nghĩa với phân loại khách), tính theo ngày đặt, ngày theo giờ Việt Nam.
 */
@Injectable()
export class AdminStatsService {
  private readonly excluded = ORDER_STATUSES_EXCLUDED_FROM_STATS.map((s) => OrderStatusCodec.toCode(s));
  private readonly excludedSql = sqlIntList(this.excluded);

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private async window(from: Date): Promise<Window> {
    const a = await this.prisma.order.aggregate({
      where: { placedAt: { gte: from }, status: { notIn: this.excluded } },
      _count: { _all: true },
      _sum: { totalAmount: true },
    });
    return { orders: a._count._all, revenue: toSafeNumber(a._sum.totalAmount ?? 0n) };
  }

  async overview(now = new Date()) {
    const today = startOfVnDay(now);
    const dailyFrom = new Date(today.getTime() - (DAILY_DAYS - 1) * DAY_MS);

    const [groups, awaitingPayment, todayW, w7, w30, rows] = await Promise.all([
      this.prisma.order.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.order.count({
        where: {
          paymentStatus: PaymentStatusCodec.toCode('UNPAID'),
          status: { in: [OrderStatusCodec.toCode('PLACED'), OrderStatusCodec.toCode('CONFIRMED')] },
        },
      }),
      this.window(today),
      this.window(new Date(today.getTime() - 6 * DAY_MS)),
      this.window(new Date(today.getTime() - 29 * DAY_MS)),
      this.prisma.$queryRawUnsafe<Array<{ day: Date; orders: bigint; revenue: bigint }>>(
        `SELECT DATE(${vnTime('placed_at')}) AS day, COUNT(*) AS orders, CAST(COALESCE(SUM(total_amount), 0) AS SIGNED) AS revenue
           FROM orders
          WHERE placed_at >= ? AND status NOT IN (${this.excludedSql})
          GROUP BY 1`,
        dailyFrom,
      ),
    ]);

    const byStatus = Object.fromEntries(OrderStatusCodec.names.map((n) => [n, 0])) as Record<string, number>;
    for (const g of groups) byStatus[OrderStatusCodec.toName(g.status)] = g._count._all;

    // Điền đủ DAILY_DAYS ngày (ngày không có đơn là 0) để biểu đồ liền mạch.
    const byDay = new Map(rows.map((r) => [r.day.toISOString().slice(0, 10), { orders: Number(r.orders), revenue: toSafeNumber(r.revenue) }]));
    const daily = Array.from({ length: DAILY_DAYS }, (_, i) => {
      const date = vnDateKey(new Date(dailyFrom.getTime() + i * DAY_MS));
      return { date, ...(byDay.get(date) ?? { orders: 0, revenue: 0 }) };
    });

    return {
      byStatus,
      /** Đơn chuyển khoản chưa thanh toán đang giữ hàng (PLACED hoặc CONFIRMED). */
      awaitingPayment,
      /** Đơn đã giao chờ CSKH xác nhận hoàn tất. */
      cskhWaiting: byStatus.DELIVERED ?? 0,
      today: todayW,
      last7Days: w7,
      last30Days: w30,
      daily,
    };
  }

  /**
   * Đơn theo nguồn trong khoảng ngày [from, to] (giờ Việt Nam): mỗi dòng là một CTV/team và kênh của link khách bấm
   * (affiliateId null = khách tự vào, không qua CTV; tách theo `source` = nguồn truy cập web tự nhận, null ở đơn cũ). Chỉ đơn hợp lệ (không CANCELLED, RETURNED), doanh thu cùng định nghĩa
   * với báo cáo. `viaCode`: số đơn khách nhập mã giới thiệu lúc đặt (không qua link nên không biết kênh).
   */
  async sources(fromRaw: unknown, toRaw: unknown) {
    const { from, to, start, end } = parseVnDateRange(fromRaw, toRaw, REPORT_MAX_DAYS);
    const rows = await this.prisma.$queryRawUnsafe<Array<{ affiliate_id: string | null; channel_code: string | null; source: string | null; orders: bigint; via_code: bigint; revenue: bigint }>>(
      `SELECT affiliate_id, channel_code, CASE WHEN affiliate_id IS NULL THEN traffic_source END AS source, COUNT(*) AS orders,
              CAST(SUM(CASE WHEN attribution_source = ? THEN 1 ELSE 0 END) AS SIGNED) AS via_code,
              CAST(COALESCE(SUM(total_amount), 0) AS SIGNED) AS revenue
         FROM orders
        WHERE placed_at >= ? AND placed_at < ? AND status NOT IN (${this.excludedSql})
        GROUP BY 1, 2, 3
        ORDER BY revenue DESC`,
      AttributionSourceCode.CODE, start, end,
    );
    return {
      range: { from, to },
      rows: rows.map((r) => ({ affiliateId: r.affiliate_id, channelCode: r.channel_code, source: r.source, orders: Number(r.orders), viaCode: Number(r.via_code), revenue: toSafeNumber(r.revenue) })),
    };
  }

  /**
   * Báo cáo theo khoảng ngày [from, to] (cả hai đầu, giờ Việt Nam, tối đa REPORT_MAX_DAYS ngày). Doanh thu cùng định nghĩa với tổng quan:
   * đơn hợp lệ (không CANCELLED, RETURNED) theo ngày đặt. `byStatus` đếm mọi đơn đặt trong khoảng, kể cả đơn hủy và hoàn.
   */
  async report(fromRaw: unknown, toRaw: unknown) {
    const { from, to, start, end, days } = parseVnDateRange(fromRaw, toRaw, REPORT_MAX_DAYS);

    const range = { placedAt: { gte: start, lt: end } };
    const valid = { ...range, status: { notIn: this.excluded } };
    const [totals, viaAffiliate, statusGroups, paymentGroups, dailyRows, topRows] = await Promise.all([
      this.prisma.order.aggregate({ where: valid, _count: { _all: true }, _sum: { totalAmount: true, shippingFee: true } }),
      this.prisma.order.aggregate({ where: { ...valid, affiliateId: { not: null } }, _count: { _all: true }, _sum: { totalAmount: true } }),
      this.prisma.order.groupBy({ by: ['status'], where: range, _count: { _all: true } }),
      this.prisma.order.groupBy({ by: ['paymentMethod'], where: valid, _count: { _all: true }, _sum: { totalAmount: true } }),
      this.prisma.$queryRawUnsafe<Array<{ day: Date; orders: bigint; revenue: bigint }>>(
        `SELECT DATE(${vnTime('placed_at')}) AS day, COUNT(*) AS orders, CAST(COALESCE(SUM(total_amount), 0) AS SIGNED) AS revenue
           FROM orders
          WHERE placed_at >= ? AND placed_at < ? AND status NOT IN (${this.excludedSql})
          GROUP BY 1`,
        start, end,
      ),
      this.prisma.$queryRawUnsafe<Array<{ product_id: string; name: string; quantity: bigint; revenue: bigint }>>(
        `SELECT i.product_id, MAX(i.product_name) AS name, CAST(SUM(i.quantity) AS SIGNED) AS quantity, CAST(COALESCE(SUM(i.line_total), 0) AS SIGNED) AS revenue
           FROM order_items i JOIN orders o ON o.id = i.order_id
          WHERE o.placed_at >= ? AND o.placed_at < ? AND o.status NOT IN (${this.excludedSql})
          GROUP BY i.product_id
          ORDER BY revenue DESC, quantity DESC
          LIMIT 10`,
        start, end,
      ),
    ]);

    const orders = totals._count._all;
    const revenue = toSafeNumber(totals._sum.totalAmount ?? 0n);
    const byStatus = Object.fromEntries(OrderStatusCodec.names.map((n) => [n, 0])) as Record<string, number>;
    for (const g of statusGroups) byStatus[OrderStatusCodec.toName(g.status)] = g._count._all;

    const byDay = new Map(dailyRows.map((r) => [r.day.toISOString().slice(0, 10), { orders: Number(r.orders), revenue: toSafeNumber(r.revenue) }]));
    const daily = Array.from({ length: days }, (_, i) => {
      const date = vnDateKey(new Date(start.getTime() + i * DAY_MS));
      return { date, ...(byDay.get(date) ?? { orders: 0, revenue: 0 }) };
    });

    return {
      range: { from, to, days },
      totals: {
        orders,
        revenue,
        averageOrderValue: orders === 0 ? 0 : Math.round(revenue / orders),
        shippingRevenue: toSafeNumber(totals._sum.shippingFee ?? 0n),
        viaAffiliate: { orders: viaAffiliate._count._all, revenue: toSafeNumber(viaAffiliate._sum.totalAmount ?? 0n) },
      },
      byStatus,
      byPayment: paymentGroups.map((g) => ({ method: PaymentMethodCodec.toName(g.paymentMethod), orders: g._count._all, revenue: toSafeNumber(g._sum.totalAmount ?? 0n) })),
      daily,
      topProducts: topRows.map((r) => ({ productId: r.product_id, name: r.name, quantity: Number(r.quantity), revenue: toSafeNumber(r.revenue) })),
    };
  }
}
