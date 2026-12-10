// Báo cáo nguồn đơn hàng cho admin: gộp hoạt động (tracking) và đơn, tiền (ordering) theo từng CTV/team và kênh của link.
import { channelName } from '../partner';

/** Hoạt động qua link của một CTV/team trên một kênh (GET /traffic-sources). Chỉ là hoạt động, không phải hoa hồng. */
export interface SourceActivity { affiliateId: string; channelCode: string | null; clicks: number; visitors: number; productViews: number; addToCart: number; checkoutStarts: number }
/** Đơn hợp lệ theo nguồn (GET /orders/sources). affiliateId null = khách tự vào web, không qua CTV. */
export interface SourceOrders { affiliateId: string | null; channelCode: string | null; orders: number; viaCode: number; revenue: number }
export interface SourceRow extends Omit<SourceActivity, 'affiliateId'>, Omit<SourceOrders, 'affiliateId' | 'channelCode'> { affiliateId: string | null }

const EMPTY = { clicks: 0, visitors: 0, productViews: 0, addToCart: 0, checkoutStarts: 0, orders: 0, viaCode: 0, revenue: 0 };

/**
 * Gộp hai nguồn số liệu theo (CTV, kênh). Xếp CTV có doanh thu (rồi lượt bấm) cao lên trước, các kênh của cùng CTV đứng liền nhau;
 * dòng khách tự vào web (không qua CTV) luôn ở cuối.
 */
export function mergeSources(activity: SourceActivity[], orders: SourceOrders[]): SourceRow[] {
  const rows = new Map<string, SourceRow>();
  const row = (affiliateId: string | null, channelCode: string | null) => {
    const key = `${affiliateId ?? ''}|${channelCode ?? ''}`;
    let r = rows.get(key);
    if (!r) rows.set(key, (r = { affiliateId, channelCode, ...EMPTY }));
    return r;
  };
  for (const a of activity) {
    const r = row(a.affiliateId, a.channelCode);
    Object.assign(r, { clicks: a.clicks, visitors: a.visitors, productViews: a.productViews, addToCart: a.addToCart, checkoutStarts: a.checkoutStarts });
  }
  for (const o of orders) {
    // Khách tự vào web: không có kênh để phân biệt, gộp một dòng.
    const r = row(o.affiliateId, o.affiliateId ? o.channelCode : null);
    r.orders += o.orders; r.viaCode += o.viaCode; r.revenue += o.revenue;
  }
  const list = [...rows.values()];
  const byAffiliate = new Map<string, { revenue: number; clicks: number }>();
  for (const r of list) {
    if (!r.affiliateId) continue;
    const t = byAffiliate.get(r.affiliateId) ?? { revenue: 0, clicks: 0 };
    t.revenue += r.revenue; t.clicks += r.clicks;
    byAffiliate.set(r.affiliateId, t);
  }
  return list.sort((a, b) => {
    if (!a.affiliateId || !b.affiliateId) return a.affiliateId ? -1 : b.affiliateId ? 1 : 0;
    const ta = byAffiliate.get(a.affiliateId)!, tb = byAffiliate.get(b.affiliateId)!;
    return tb.revenue - ta.revenue || tb.clicks - ta.clicks || a.affiliateId.localeCompare(b.affiliateId)
      || b.revenue - a.revenue || b.clicks - a.clicks;
  });
}

/** Tổng các cột, để hiện dòng tổng cộng. */
export function sourceTotals(rows: SourceRow[]): typeof EMPTY {
  const t = { ...EMPTY };
  for (const r of rows) for (const k of Object.keys(EMPTY) as Array<keyof typeof EMPTY>) t[k] += r[k];
  return t;
}

/** Tên kênh hiển thị cho admin: link không gắn kênh thì ghi rõ là link chung. */
export const sourceChannelLabel = (r: Pick<SourceRow, 'affiliateId' | 'channelCode'>): string =>
  !r.affiliateId ? '—' : r.channelCode ? channelName(r.channelCode) : 'Link chung (không gắn kênh)';

/** Chỉ số vẽ biểu đồ nguồn. Lượt bấm không có ở khách tự vào web (chưa ghi). */
export type SourceMetric = 'revenue' | 'orders' | 'clicks';
export const SOURCE_METRIC_LABEL: Record<SourceMetric, string> = { revenue: 'Doanh thu', orders: 'Số đơn', clicks: 'Lượt bấm link' };

/** Khóa nhóm kênh: mã kênh, "general" (link chung không gắn kênh) hoặc "direct" (khách tự vào web). */
export const channelKey = (r: Pick<SourceRow, 'affiliateId' | 'channelCode'>): string => (!r.affiliateId ? 'direct' : r.channelCode ?? 'general');
const channelKeyLabel = (key: string): string => (key === 'direct' ? 'Khách tự vào web' : key === 'general' ? 'Link chung (không gắn kênh)' : channelName(key));

export interface ChannelSlice { key: string; name: string; value: number; orders: number; revenue: number; clicks: number }

/**
 * Gộp mọi team/CTV theo kênh (mạng xã hội) cho một chỉ số; kênh lớn trước. Thứ tự này cũng dùng để gán màu, nên cùng một kênh
 * có cùng màu ở mọi biểu đồ trên trang. Với lượt bấm thì bỏ nhóm khách tự vào web.
 */
export function channelSlices(rows: SourceRow[], metric: SourceMetric): ChannelSlice[] {
  const map = new Map<string, ChannelSlice>();
  for (const r of rows) {
    const key = channelKey(r);
    if (metric === 'clicks' && key === 'direct') continue;
    let s = map.get(key);
    if (!s) map.set(key, (s = { key, name: channelKeyLabel(key), value: 0, orders: 0, revenue: 0, clicks: 0 }));
    s.orders += r.orders; s.revenue += r.revenue; s.clicks += r.clicks; s.value += r[metric];
  }
  return [...map.values()].sort((a, b) => b.value - a.value || b.revenue - a.revenue || a.name.localeCompare(b.name));
}

export interface TeamBar { affiliateId: string; total: number; segments: Array<{ key: string; name: string; value: number }> }

/** Mỗi team/CTV một thanh, chia đoạn theo kênh (theo thứ tự `channelOrder`); team lớn trước, bỏ team bằng 0. */
export function teamBars(rows: SourceRow[], metric: SourceMetric, channelOrder: string[]): TeamBar[] {
  const map = new Map<string, Map<string, number>>();
  for (const r of rows) {
    if (!r.affiliateId) continue;
    const m = map.get(r.affiliateId) ?? new Map<string, number>();
    m.set(channelKey(r), (m.get(channelKey(r)) ?? 0) + r[metric]);
    map.set(r.affiliateId, m);
  }
  const rank = (k: string) => { const i = channelOrder.indexOf(k); return i < 0 ? channelOrder.length : i; };
  return [...map.entries()]
    .map(([affiliateId, m]) => ({
      affiliateId,
      total: [...m.values()].reduce((a, b) => a + b, 0),
      segments: [...m.entries()].filter(([, v]) => v > 0).sort((a, b) => rank(a[0]) - rank(b[0])).map(([key, value]) => ({ key, name: channelKeyLabel(key), value })),
    }))
    .filter((t) => t.total > 0)
    .sort((a, b) => b.total - a.total || a.affiliateId.localeCompare(b.affiliateId));
}
