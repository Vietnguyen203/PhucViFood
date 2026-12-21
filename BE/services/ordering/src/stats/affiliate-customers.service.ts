import { Inject, Injectable } from '@nestjs/common';
import { AppException, PageResult, parsePageParams } from '@phucvi/shared-library/api';
import { OrderStatusCodec } from '@phucvi/shared-library/contracts';
import { maskCustomerName, ORDER_STATUSES_EXCLUDED_FROM_STATS } from '@phucvi/shared-library/utils';
import { PrismaService } from '../prisma/prisma.service';
import { sqlIntList, startOfVnDay, vnTime } from './admin-stats.service';

const DAY_MS = 86_400_000;
const VN_OFFSET_MS = 7 * 3_600_000;

export type CustomerInterval = 'day' | 'month';
/** Số mốc của biểu đồ khách mới: 30 ngày hoặc 12 tháng gần nhất (giờ Việt Nam). */
export const TIMELINE_POINTS: Record<CustomerInterval, number> = { day: 30, month: 12 };
/** Số khách nhiều đơn nhất trả về cho biểu đồ. */
export const TOP_CUSTOMERS = 10;

/** Sắp xếp danh sách: tên chuỗi ngoài API -> ORDER BY (danh sách trắng, không ghép chuỗi người dùng vào SQL). */
const SORTS: Record<string, string> = {
  '-lastOrderAt': 'c.last_at DESC',
  lastOrderAt: 'c.last_at ASC',
  '-firstOrderAt': 'c.first_at DESC',
  firstOrderAt: 'c.first_at ASC',
  '-orders': 'c.orders DESC, c.last_at DESC',
};

type Row = { orders: number | bigint; first_at: Date; last_at: Date; ship_name: string; ship_phone: string; ship_province: string; ship_ward: string; ship_address_line: string };

/** Mốc (yyyy-mm-dd hoặc yyyy-mm) của các điểm trên biểu đồ, cũ trước mới sau, kết thúc ở ngày/tháng chứa `now`. */
export function timelineKeys(interval: CustomerInterval, now: Date): string[] {
  const n = TIMELINE_POINTS[interval];
  if (interval === 'day') {
    const today = startOfVnDay(now).getTime() + VN_OFFSET_MS;
    return Array.from({ length: n }, (_, i) => new Date(today - (n - 1 - i) * DAY_MS).toISOString().slice(0, 10));
  }
  const vn = new Date(now.getTime() + VN_OFFSET_MS);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth() - (n - 1 - i), 1));
    return d.toISOString().slice(0, 7);
  });
}

/** Thời điểm UTC bắt đầu mốc đầu tiên của biểu đồ. */
function timelineStart(keys: string[]): Date {
  const first = keys[0].length === 7 ? `${keys[0]}-01` : keys[0];
  return new Date(Date.parse(`${first}T00:00:00Z`) - VN_OFFSET_MS);
}

/**
 * Khách hàng của một CTV: những khách đã có đơn hợp lệ (không hủy, không hoàn trả) ghi nhận cho CTV đó, trừ đơn CTV tự mua.
 * CTV: chỉ tên viết tắt và tỉnh/thành (lấy từ đơn gần nhất), không SĐT, địa chỉ, email hay mã khách.
 * Team kinh doanh (`full`): thêm họ tên đầy đủ, SĐT và địa chỉ theo đơn gần nhất.
 * Chỉ có số đơn, không có số tiền (tiền xem ở mục Hoa hồng).
 */
@Injectable()
export class AffiliateCustomersService {
  private readonly excluded = ORDER_STATUSES_EXCLUDED_FROM_STATS.map((s) => OrderStatusCodec.toCode(s));

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** CTE dùng chung: tham số đầu tiên (?) = affiliateId; mã trạng thái bị loại ghép sẵn (số nguyên). `latest`: đơn gần nhất của mỗi khách. */
  private readonly base = `
    WITH v AS (
      SELECT customer_id, placed_at, ship_name, ship_phone, ship_province, ship_ward, ship_address_line FROM orders
      WHERE affiliate_id = ? AND is_self_purchase = false AND status NOT IN (${sqlIntList(this.excluded)})
    ), c AS (
      SELECT customer_id, COUNT(*) AS orders, MIN(placed_at) AS first_at, MAX(placed_at) AS last_at FROM v GROUP BY customer_id
    ), ranked AS (
      SELECT customer_id, ship_name, ship_phone, ship_province, ship_ward, ship_address_line,
             ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY placed_at DESC) AS rn FROM v
    ), latest AS (
      SELECT customer_id, ship_name, ship_phone, ship_province, ship_ward, ship_address_line FROM ranked WHERE rn = 1
    )`;

  private view(r: Row, full: boolean) {
    const base = { name: maskCustomerName(r.ship_name), province: r.ship_province, orders: Number(r.orders), firstOrderAt: r.first_at, lastOrderAt: r.last_at };
    return full ? { ...base, name: r.ship_name, phone: r.ship_phone, ward: r.ship_ward, addressLine: r.ship_address_line } : base;
  }

  private rows(affiliateId: string, orderBy: string, limit: number, offset: number) {
    return this.prisma.$queryRawUnsafe<Row[]>(
      `${this.base} SELECT c.orders, c.first_at, c.last_at, l.ship_name, l.ship_phone, l.ship_province, l.ship_ward, l.ship_address_line FROM c JOIN latest l USING (customer_id)
       ORDER BY ${orderBy}, c.customer_id LIMIT ? OFFSET ?`,
      affiliateId, limit, offset,
    );
  }

  async list(affiliateId: string, query: Record<string, unknown>, full = false) {
    const { page, pageSize, skip, take } = parsePageParams(query);
    const sort = typeof query.sort === 'string' && query.sort ? query.sort : '-lastOrderAt';
    const orderBy = SORTS[sort];
    if (!orderBy) throw AppException.validation([{ field: 'sort', messages: [`sort là một trong: ${Object.keys(SORTS).join(', ')}`] }]);
    const [rows, count] = await Promise.all([
      this.rows(affiliateId, orderBy, take, skip),
      this.prisma.$queryRawUnsafe<Array<{ n: bigint }>>(`${this.base} SELECT COUNT(*) AS n FROM c`, affiliateId),
    ]);
    return new PageResult(rows.map((r) => this.view(r, full)), Number(count[0]?.n ?? 0), page, pageSize);
  }

  async summary(affiliateId: string, rawInterval: unknown, now = new Date(), full = false) {
    const interval: CustomerInterval = rawInterval === undefined || rawInterval === '' ? 'day' : (rawInterval as CustomerInterval);
    if (interval !== 'day' && interval !== 'month') throw AppException.validation([{ field: 'interval', messages: ['interval là day hoặc month'] }]);
    const keys = timelineKeys(interval, now);
    const [totals, timeline, provinces, top] = await Promise.all([
      this.prisma.$queryRawUnsafe<Array<{ customers: bigint; returning_customers: bigint | null }>>(
        `${this.base} SELECT COUNT(*) AS customers, CAST(SUM(CASE WHEN orders >= 2 THEN 1 ELSE 0 END) AS SIGNED) AS returning_customers FROM c`, affiliateId,
      ),
      this.prisma.$queryRawUnsafe<Array<{ period: string; n: bigint }>>(
        `${this.base} SELECT DATE_FORMAT(${vnTime('first_at')}, '${interval === 'day' ? '%Y-%m-%d' : '%Y-%m'}') AS period, COUNT(*) AS n
         FROM c WHERE first_at >= ? GROUP BY 1`,
        affiliateId, timelineStart(keys),
      ),
      this.prisma.$queryRawUnsafe<Array<{ province: string; n: bigint }>>(
        `${this.base} SELECT ship_province AS province, COUNT(*) AS n FROM latest GROUP BY 1 ORDER BY 2 DESC, 1`, affiliateId,
      ),
      this.rows(affiliateId, SORTS['-orders'], TOP_CUSTOMERS, 0),
    ]);
    const byPeriod = new Map(timeline.map((t) => [t.period, Number(t.n)]));
    const customers = Number(totals[0]?.customers ?? 0);
    const returning = Number(totals[0]?.returning_customers ?? 0); // RETURNING là từ khóa của MariaDB nên cột đặt tên khác
    return {
      interval,
      totals: { customers, returning, oneTime: customers - returning },
      timeline: keys.map((period) => ({ period, newCustomers: byPeriod.get(period) ?? 0 })),
      byProvince: provinces.map((p) => ({ province: p.province, customers: Number(p.n) })),
      topCustomers: top.map((r) => this.view(r, full)),
    };
  }
}
