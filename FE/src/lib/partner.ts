// Kiểu dữ liệu của khu vực cộng tác viên (API /me/*). Tiền là số nguyên VND.
import type { DailyPoint } from './admin/dashboard';
import type { AdminAffiliate } from './admin/types';

export type PartnerProfile = AdminAffiliate;
export interface PartnerLink { id: string; channelCode: string; label: string; isActive: boolean; path: string; createdAt: string }
export interface CommissionSummary {
  byStatus: Record<string, { count: number; amount: number }>;
  payable: number;
  pendingAdjustments: { count: number; amount: number };
}
export interface PartnerStats {
  range: { from: string; to: string };
  clicks: { total: number; uniqueVisitors: number; byChannel: Array<{ channelCode: string | null; clicks: number; visitors: number }> };
  events: Array<{ channelCode: string | null; type: 'PRODUCT_VIEW' | 'ADD_TO_CART' | 'CHECKOUT_START'; count: number }>;
  /** Gom theo ngày hay tháng (giờ Việt Nam). */
  interval: StatsInterval;
  /** Chỉ các mốc có dữ liệu; dùng `fillTimeline` để có đủ mốc liên tiếp. */
  timeline: ActivityPoint[];
  /** Tối đa 10 sản phẩm được xem/thêm giỏ nhiều nhất qua link của CTV. */
  topProducts: Array<{ productId: string; views: number; addToCart: number }>;
}
export type StatsInterval = 'day' | 'month';
export interface ActivityPoint { period: string; clicks: number; visitors: number; productViews: number; addToCart: number; checkoutStarts: number }
export type ActivityMetric = Exclude<keyof ActivityPoint, 'period'>;
export interface PartnerOrder {
  id: string; code: string; status: string; customer: string; channelCode: string | null; isSelfPurchase: boolean;
  subtotalAmount: number; shippingFee: number; totalAmount: number; placedAt: string; deliveredAt: string | null; completedAt: string | null;
  items?: Array<{ name: string; quantity: number; lineTotal: number }>;
}

export const EVENT_LABEL: Record<string, string> = { PRODUCT_VIEW: 'Xem sản phẩm', ADD_TO_CART: 'Thêm vào giỏ', CHECKOUT_START: 'Bắt đầu thanh toán' };

/** Link đầy đủ để chia sẻ từ đường dẫn backend trả (`/r/{mã}?c={kênh}`). */
export const shareUrl = (origin: string, path: string) => `${origin.replace(/\/+$/, '')}${path}`;

/**
 * Link giới thiệu dùng chung mọi nơi (không ghi kênh, trang đón link tự nhận biết Facebook, Zalo, TikTok...).
 * Có `slug` thì khách vào thẳng trang sản phẩm đó, không có thì về trang chủ.
 */
export const referralUrl = (origin: string, code: string, slug?: string) =>
  shareUrl(origin, `/r/${encodeURIComponent(code)}${slug ? `?to=/products/${encodeURIComponent(slug)}` : ''}`);

const VN_OFFSET_MS = 7 * 3_600_000;
const DAY_MS = 86_400_000;
const vnDay = (d: Date): string => new Date(d.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);

/**
 * Hoa hồng phát sinh theo ngày (giờ Việt Nam) trong `days` ngày gần nhất tính đến hôm nay, đủ ngày liên tiếp (ngày không có là 0).
 * Bỏ hoa hồng đã hủy. `revenue` của điểm là tổng tiền hoa hồng (dùng chung kiểu với biểu đồ doanh thu của admin), `orders` là số khoản.
 */
export function commissionsByDay(items: Array<{ createdAt: string; amount: number; status: string }>, days: number, now: Date = new Date()): DailyPoint[] {
  const to = vnDay(now);
  return commissionsByRange(items, new Date(Date.parse(`${to}T00:00:00Z`) - (days - 1) * DAY_MS).toISOString().slice(0, 10), to);
}

/** Như commissionsByDay nhưng theo khoảng ngày chọn tay (YYYY-MM-DD, tính cả hai đầu, theo giờ Việt Nam). */
export function commissionsByRange(items: Array<{ createdAt: string; amount: number; status: string }>, from: string, to: string): DailyPoint[] {
  const points = new Map<string, DailyPoint>();
  for (let t = Date.parse(`${from}T00:00:00Z`), end = Date.parse(`${to}T00:00:00Z`); t <= end; t += DAY_MS) {
    const date = new Date(t).toISOString().slice(0, 10);
    points.set(date, { date, orders: 0, revenue: 0 });
  }
  for (const c of items) {
    if (c.status === 'CANCELLED') continue;
    const p = points.get(vnDay(new Date(c.createdAt)));
    if (p) { p.orders += 1; p.revenue += c.amount; }
  }
  return [...points.values()];
}

/** Tên các chỉ số hoạt động (đều là lượt, không phải tiền). */
export const ACTIVITY_METRIC_LABEL: Record<ActivityMetric, string> = {
  clicks: 'Lượt bấm', visitors: 'Người truy cập', productViews: 'Xem sản phẩm', addToCart: 'Thêm vào giỏ', checkoutStarts: 'Bắt đầu thanh toán',
};

/** Tên kênh (mạng xã hội) dễ đọc; kênh CTV tự đặt thì giữ nguyên mã. */
const CHANNEL_NAME: Record<string, string> = { facebook: 'Facebook', tiktok: 'TikTok', zalo: 'Zalo', youtube: 'YouTube', instagram: 'Instagram', threads: 'Threads', shopee: 'Shopee' };
export const channelName = (code: string | null): string => (code ? CHANNEL_NAME[code] ?? code : 'Không rõ kênh');

export interface ChannelRow { channelCode: string | null; clicks: number; visitors: number; productViews: number; addToCart: number; checkoutStarts: number }

/** Gộp lượt bấm và tương tác theo từng kênh, kênh nhiều lượt bấm (rồi nhiều tương tác) đứng trước. */
export function channelBreakdown(stats: Pick<PartnerStats, 'clicks' | 'events'>): ChannelRow[] {
  const rows = new Map<string | null, ChannelRow>();
  const row = (code: string | null) => {
    let r = rows.get(code);
    if (!r) rows.set(code, (r = { channelCode: code, clicks: 0, visitors: 0, productViews: 0, addToCart: 0, checkoutStarts: 0 }));
    return r;
  };
  for (const c of stats.clicks.byChannel) Object.assign(row(c.channelCode), { clicks: c.clicks, visitors: c.visitors });
  const key = { PRODUCT_VIEW: 'productViews', ADD_TO_CART: 'addToCart', CHECKOUT_START: 'checkoutStarts' } as const;
  for (const e of stats.events) if (key[e.type]) row(e.channelCode)[key[e.type]] += e.count;
  const interactions = (r: ChannelRow) => r.productViews + r.addToCart + r.checkoutStarts;
  return [...rows.values()].sort((a, b) => b.clicks - a.clicks || interactions(b) - interactions(a) || channelName(a.channelCode).localeCompare(channelName(b.channelCode)));
}

/** Nhãn mốc trên trục: ngày "dd/mm", tháng "mm/yyyy". */
export const periodLabel = (period: string): string => (period.length === 7 ? `${period.slice(5, 7)}/${period.slice(0, 4)}` : `${period.slice(8, 10)}/${period.slice(5, 7)}/${period.slice(0, 4)}`);

/**
 * Đủ các mốc ngày/tháng liên tiếp (giờ Việt Nam) từ `from` tới trước `to`, mốc không có dữ liệu là 0, để biểu đồ
 * không bỏ trống ngày nào.
 */
export function fillTimeline(rows: ActivityPoint[], range: { from: string; to: string }, interval: StatsInterval): ActivityPoint[] {
  const byPeriod = new Map(rows.map((r) => [r.period, r]));
  const first = vnDay(new Date(range.from));
  const last = vnDay(new Date(Date.parse(range.to) - 1));
  const periods: string[] = [];
  if (interval === 'day') {
    for (let t = Date.parse(`${first}T00:00:00Z`); t <= Date.parse(`${last}T00:00:00Z`); t += DAY_MS) periods.push(new Date(t).toISOString().slice(0, 10));
  } else {
    let [y, m] = [Number(first.slice(0, 4)), Number(first.slice(5, 7))];
    const end = last.slice(0, 7);
    for (;;) {
      const p = `${y}-${String(m).padStart(2, '0')}`;
      periods.push(p);
      if (p >= end) break;
      if (++m > 12) { m = 1; y++; }
    }
  }
  return periods.map((period) => byPeriod.get(period) ?? { period, clicks: 0, visitors: 0, productViews: 0, addToCart: 0, checkoutStarts: 0 });
}

/** Khoảng thống kê CTV chọn: số ngày gần nhất, hoặc từ ngày tới ngày (giờ Việt Nam, gồm cả ngày cuối). */
export type StatsRange = { kind: 'days'; days: number } | { kind: 'custom'; from: string; to: string };
/** Backend chỉ cho tối đa 366 ngày. */
export const MAX_RANGE_DAYS = 366;

/** Đổi khoảng đã chọn thành mốc ISO gửi API; `error` khi ngày không hợp lệ. */
export function rangeToQuery(range: StatsRange, now: Date = new Date()): { from: string; to: string } | { error: string } {
  if (range.kind === 'days') return { from: new Date(now.getTime() - range.days * DAY_MS).toISOString(), to: now.toISOString() };
  const re = /^\d{4}-\d{2}-\d{2}$/;
  if (!re.test(range.from) || !re.test(range.to)) return { error: 'Chọn đủ ngày bắt đầu và ngày kết thúc.' };
  const from = Date.parse(`${range.from}T00:00:00+07:00`);
  const to = Date.parse(`${range.to}T00:00:00+07:00`) + DAY_MS;
  if (Number.isNaN(from) || Number.isNaN(to)) return { error: 'Ngày không hợp lệ.' };
  if (from >= to) return { error: 'Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.' };
  if (to - from > MAX_RANGE_DAYS * DAY_MS) return { error: `Chỉ xem được tối đa ${MAX_RANGE_DAYS} ngày một lần.` };
  return { from: new Date(from).toISOString(), to: new Date(to).toISOString() };
}

/** Hôm nay theo giờ Việt Nam (YYYY-MM-DD), dùng làm mặc định và giới hạn ô chọn ngày. */
export const vnToday = (now: Date = new Date()): string => vnDay(now);

/** Tên và trạng thái sản phẩm theo mã (API /product-summaries, gồm cả sản phẩm đã ẩn hoặc đã xóa). */
export type ProductAvailability = 'ACTIVE' | 'HIDDEN' | 'DELETED';
export interface ProductSummary { id: string; name: string; slug: string; imageUrl: string | null; availability: ProductAvailability }
export const PRODUCT_AVAILABILITY_LABEL: Record<ProductAvailability, string> = { ACTIVE: 'Đang bán', HIDDEN: 'Đang ẩn', DELETED: 'Đã xóa' };
/** Backend nhận tối đa chừng này mã mỗi lần. */
export const PRODUCT_SUMMARY_BATCH = 100;

/** Chia danh sách thành các lô không quá `size` phần tử (bỏ trùng, giữ thứ tự). */
export function chunk<T>(items: T[], size: number): T[][] {
  const unique = [...new Set(items)];
  const out: T[][] = [];
  for (let i = 0; i < unique.length; i += size) out.push(unique.slice(i, i + size));
  return out;
}

/** Khoảng xem ở Tổng quan CTV: Ngày = hôm nay, Tháng = tháng này, Năm = 12 tháng gần nhất (tính cả tháng này). */
export type OverviewPeriod = 'day' | 'month' | 'year';
export const OVERVIEW_PERIODS: Array<{ key: OverviewPeriod; label: string }> = [
  { key: 'day', label: 'Ngày' }, { key: 'month', label: 'Tháng' }, { key: 'year', label: 'Năm' },
];

/** Ngày đầu và ngày cuối (YYYY-MM-DD, tính cả hai đầu, giờ Việt Nam) của khoảng xem. */
export function periodRange(period: OverviewPeriod, today: string = vnToday()): { from: string; to: string } {
  if (period === 'day') return { from: today, to: today };
  if (period === 'month') return { from: `${today.slice(0, 8)}01`, to: today };
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)) - 11;
  const start = new Date(Date.UTC(y, m - 1, 1)).toISOString().slice(0, 10);
  return { from: start, to: today };
}

/** Mô tả khoảng xem cho người dùng, vd "Hôm nay, 09/12/2026", "Tháng 12/2026", "12 tháng: 01/2026 – 12/2026". */
export function periodText(period: OverviewPeriod, today: string = vnToday()): string {
  const r = periodRange(period, today);
  const dmy = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
  const my = (d: string) => `${d.slice(5, 7)}/${d.slice(0, 4)}`;
  if (period === 'day') return `Hôm nay, ${dmy(today)}`;
  if (period === 'month') return `Tháng ${my(today)}`;
  return `12 tháng: ${my(r.from)} – ${my(r.to)}`;
}

/** Hoa hồng gom theo tháng (khóa YYYY-MM, đủ mọi tháng trong khoảng, kể cả tháng không có khoản nào); bỏ khoản đã hủy. */
export function commissionsByMonth(items: Array<{ createdAt: string; amount: number; status: string }>, from: string, to: string): DailyPoint[] {
  const points = new Map<string, DailyPoint>();
  let y = Number(from.slice(0, 4)), m = Number(from.slice(5, 7));
  const endKey = to.slice(0, 7);
  for (;;) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    points.set(key, { date: key, orders: 0, revenue: 0 });
    if (key >= endKey) break;
    m += 1; if (m > 12) { m = 1; y += 1; }
  }
  for (const c of items) {
    if (c.status === 'CANCELLED') continue;
    const p = points.get(vnDay(new Date(c.createdAt)).slice(0, 7));
    if (p) { p.orders += 1; p.revenue += c.amount; }
  }
  return [...points.values()];
}
