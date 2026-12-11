// Báo cáo nguồn đơn hàng cho admin: gộp hoạt động (tracking) và đơn, tiền (ordering) theo từng CTV/team và kênh của link,
// còn khách tự vào web (không qua link CTV) thì theo nguồn web tự nhận (Google, Facebook, gõ thẳng...).
import { channelName } from '../partner';

/**
 * Hoạt động của một nguồn (GET /traffic-sources). Dòng CTV: affiliateId + channelCode (null = link chung), source null.
 * Dòng khách tự vào: affiliateId null, source = facebook, google, direct... Chỉ là hoạt động, không phải hoa hồng.
 */
export interface SourceActivity {
  affiliateId: string | null; channelCode: string | null; source: string | null;
  visits: number; clicks: number; visitors: number; productViews: number; addToCart: number; checkoutStarts: number;
}
/** Đơn hợp lệ theo nguồn (GET /orders/sources). Khách tự vào: source là nguồn lúc đặt, null ở đơn trước khi có tính năng này. */
export interface SourceOrders { affiliateId: string | null; channelCode: string | null; source: string | null; orders: number; viaCode: number; revenue: number }
export interface SourceRow extends SourceActivity { orders: number; viaCode: number; revenue: number }

const EMPTY = { visits: 0, clicks: 0, visitors: 0, productViews: 0, addToCart: 0, checkoutStarts: 0, orders: 0, viaCode: 0, revenue: 0 };
/** Khóa nguồn của đơn khách tự vào đặt trước khi web ghi nguồn. */
const UNKNOWN = 'unknown';

/**
 * Gộp hai nguồn số liệu. Xếp CTV có doanh thu (rồi lượt bấm) cao lên trước, các kênh của cùng CTV đứng liền nhau; các dòng khách
 * tự vào web luôn ở cuối, nguồn nhiều doanh thu rồi nhiều lượt vào trước.
 */
export function mergeSources(activity: SourceActivity[], orders: SourceOrders[]): SourceRow[] {
  const rows = new Map<string, SourceRow>();
  const row = (affiliateId: string | null, channelCode: string | null, source: string | null) => {
    const ch = affiliateId ? channelCode : null;
    const src = affiliateId ? null : source ?? UNKNOWN;
    const key = `${affiliateId ?? ''}|${ch ?? ''}|${src ?? ''}`;
    let r = rows.get(key);
    if (!r) rows.set(key, (r = { affiliateId, channelCode: ch, source: src, ...EMPTY }));
    return r;
  };
  for (const a of activity) {
    const r = row(a.affiliateId, a.channelCode, a.source ?? 'direct');
    r.visits += a.visits; r.clicks += a.clicks; r.visitors += a.visitors; r.productViews += a.productViews; r.addToCart += a.addToCart; r.checkoutStarts += a.checkoutStarts;
  }
  for (const o of orders) {
    const r = row(o.affiliateId, o.channelCode, o.source);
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
    if (!a.affiliateId || !b.affiliateId) {
      if (a.affiliateId || b.affiliateId) return a.affiliateId ? -1 : 1;
      return b.revenue - a.revenue || b.visits - a.visits || (a.source ?? '').localeCompare(b.source ?? '');
    }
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

/** Tên nguồn dễ đọc: mạng xã hội theo tên kênh, cùng vài nguồn đặc biệt. */
export function sourceName(key: string): string {
  if (key === 'direct') return 'Gõ thẳng / không rõ';
  if (key === 'referral') return 'Trang web khác';
  if (key === 'google') return 'Google';
  if (key === 'bing') return 'Bing';
  if (key === 'coccoc') return 'Cốc Cốc';
  if (key === 'messenger') return 'Messenger';
  if (key === UNKNOWN) return 'Chưa ghi nguồn (đơn cũ)';
  if (key === 'general') return 'Link CTV chung (không gắn kênh)';
  return channelName(key);
}

/** Tên kênh/nguồn của một dòng: kênh của link CTV, hoặc nguồn web tự nhận của khách tự vào. */
export const sourceChannelLabel = (r: Pick<SourceRow, 'affiliateId' | 'channelCode'> & { source?: string | null }): string =>
  r.affiliateId ? (r.channelCode ? sourceName(r.channelCode) : 'Link chung (không gắn kênh)') : sourceName(r.source ?? 'direct');

/** Chỉ số vẽ biểu đồ nguồn. Lượt bấm link chỉ có ở khách qua link CTV. */
export type SourceMetric = 'revenue' | 'orders' | 'visits' | 'clicks';
export const SOURCE_METRIC_LABEL: Record<SourceMetric, string> = { revenue: 'Doanh thu', orders: 'Số đơn', visits: 'Lượt vào', clicks: 'Lượt bấm link' };

/**
 * Khóa nhóm theo mạng xã hội / nguồn: kênh của link CTV ("general" nếu link không gắn kênh) hoặc nguồn của khách tự vào.
 * Cùng một mạng (vd Facebook qua link CTV và Facebook tự vào) gộp chung một nhóm.
 */
export const channelKey = (r: Pick<SourceRow, 'affiliateId' | 'channelCode' | 'source'>): string =>
  r.affiliateId ? r.channelCode ?? 'general' : r.source ?? UNKNOWN;

export interface ChannelSlice { key: string; name: string; value: number; orders: number; revenue: number; visits: number; clicks: number }

/**
 * Gộp mọi nguồn theo mạng xã hội cho một chỉ số; nhóm lớn trước. Thứ tự này cũng dùng để gán màu, nên cùng một kênh
 * có cùng màu ở mọi biểu đồ trên trang. Lượt bấm link chỉ tính dòng CTV.
 */
export function channelSlices(rows: SourceRow[], metric: SourceMetric): ChannelSlice[] {
  const map = new Map<string, ChannelSlice>();
  for (const r of rows) {
    if (metric === 'clicks' && !r.affiliateId) continue;
    const key = channelKey(r);
    let s = map.get(key);
    if (!s) map.set(key, (s = { key, name: sourceName(key), value: 0, orders: 0, revenue: 0, visits: 0, clicks: 0 }));
    s.orders += r.orders; s.revenue += r.revenue; s.visits += r.visits; s.clicks += r.clicks; s.value += r[metric];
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
      segments: [...m.entries()].filter(([, v]) => v > 0).sort((a, b) => rank(a[0]) - rank(b[0])).map(([key, value]) => ({ key, name: sourceName(key), value })),
    }))
    .filter((t) => t.total > 0)
    .sort((a, b) => b.total - a.total || a.affiliateId.localeCompare(b.affiliateId));
}

// ───────── Xếp hạng nguồn theo từng cột ─────────

/** Các cột xếp hạng được (đúng các cột số của bảng chi tiết). */
export type RankField = 'visits' | 'clicks' | 'visitors' | 'productViews' | 'addToCart' | 'checkoutStarts' | 'orders' | 'revenue';
export const RANK_FIELDS: RankField[] = ['visits', 'clicks', 'visitors', 'productViews', 'addToCart', 'checkoutStarts', 'orders', 'revenue'];
export const RANK_FIELD_LABEL: Record<RankField, string> = {
  visits: 'Lượt vào', clicks: 'Lượt bấm link', visitors: 'Người xem', productViews: 'Xem SP', addToCart: 'Thêm giỏ', checkoutStarts: 'Bắt đầu đặt', orders: 'Số đơn', revenue: 'Doanh thu',
};

/** Đơn vị so sánh: từng dòng (team × kênh), gộp theo team/CTV, hoặc gộp theo kênh / nguồn. */
export type RankGroup = 'row' | 'team' | 'channel';
export const RANK_GROUP_LABEL: Record<RankGroup, string> = { row: 'Team × kênh', team: 'Team / CTV', channel: 'Kênh / nguồn' };

/** Một dòng của bảng xếp hạng. `direct`: chỉ gồm khách tự vào web (không có lượt bấm link, cột đó để trống). */
export interface SourceGroup extends Record<RankField, number> {
  key: string;
  /** Team/CTV của dòng (chế độ dòng và team); null với khách tự vào hoặc chế độ kênh. */
  affiliateId: string | null;
  direct: boolean;
  /** Chế độ dòng: tên kênh; team: các kênh của team; kênh: tên kênh / nguồn. */
  label: string;
  /** Chế độ kênh: gồm bao nhiêu team/CTV, có khách tự vào không. */
  detail: string | null;
  viaCode: number;
}

const METRICS = [...RANK_FIELDS, 'viaCode'] as const;

/** Gộp các dòng nguồn theo đơn vị so sánh. "Người xem" khi gộp là tổng các dòng (một người có thể được đếm ở nhiều dòng). */
export function groupSources(rows: SourceRow[], group: RankGroup): SourceGroup[] {
  const map = new Map<string, { g: SourceGroup; names: string[]; teams: Set<string> }>();
  for (const r of rows) {
    const key = group === 'row' ? `${r.affiliateId ?? ''}|${r.channelCode ?? ''}|${r.source ?? ''}` : group === 'team' ? r.affiliateId ?? '' : channelKey(r);
    let e = map.get(key);
    if (!e) {
      const g: SourceGroup = {
        key, affiliateId: group === 'channel' ? null : r.affiliateId, direct: true, label: '', detail: null,
        visits: 0, clicks: 0, visitors: 0, productViews: 0, addToCart: 0, checkoutStarts: 0, orders: 0, revenue: 0, viaCode: 0,
      };
      map.set(key, (e = { g, names: [], teams: new Set() }));
    }
    for (const m of METRICS) e.g[m] += r[m];
    if (r.affiliateId) { e.g.direct = false; e.teams.add(r.affiliateId); }
    const name = group === 'channel' ? sourceName(key) : sourceChannelLabel(r);
    if (!e.names.includes(name)) e.names.push(name);
  }
  return [...map.values()].map(({ g, names, teams }) => {
    g.label = group === 'team' ? names.join(', ') : names[0];
    if (group === 'channel') {
      const parts = [teams.size ? `${teams.size} team/CTV` : null, g.direct || rows.some((r) => !r.affiliateId && channelKey(r) === g.key) ? 'khách tự vào' : null].filter(Boolean);
      g.detail = parts.join(' · ');
    }
    return g;
  });
}

/** Giá trị của dòng ở một cột; null khi cột không áp dụng (lượt bấm link của khách tự vào). */
export const rankValue = (g: SourceGroup, field: RankField): number | null => (field === 'clicks' && g.direct ? null : g[field]);

/**
 * Xếp hạng theo một cột, cao nhất trước. Bằng nhau thì cùng hạng (1, 1, 3); dòng bằng 0 hoặc không áp dụng không có hạng
 * và đứng cuối. Cùng giá trị thì dòng nhiều doanh thu, nhiều đơn, nhiều lượt vào đứng trước.
 */
export function rankSources(groups: SourceGroup[], field: RankField): Array<SourceGroup & { rank: number | null }> {
  const sorted = [...groups].sort((a, b) =>
    (rankValue(b, field) ?? -1) - (rankValue(a, field) ?? -1) || b.revenue - a.revenue || b.orders - a.orders || b.visits - a.visits || a.label.localeCompare(b.label));
  let rank = 0;
  let prev: number | null = null;
  return sorted.map((g, i) => {
    const v = rankValue(g, field);
    if (!v) return { ...g, rank: null };
    if (v !== prev) { rank = i + 1; prev = v; }
    return { ...g, rank };
  });
}

/**
 * Các kênh / nguồn của một team/CTV (`teamKey` là id CTV, '' là khách tự vào web), xếp theo cột đang xếp:
 * dòng con khi mở một team trong bảng xếp hạng.
 */
export function sourceChildren(rows: SourceRow[], teamKey: string, field: RankField): Array<SourceGroup & { rank: number | null }> {
  return rankSources(groupSources(rows.filter((r) => (r.affiliateId ?? '') === teamKey), 'row'), field);
}
