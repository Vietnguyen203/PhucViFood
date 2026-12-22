import { Inject, Injectable, Logger } from '@nestjs/common';
import { AppException, parseVnDateRange } from '@phucvi/shared-library/api';
import { TrackingEventTypeCodec, type TrackingEventTypeCode } from '@phucvi/shared-library/contracts';
import { DownstreamError } from '@phucvi/shared-library/http';
import { normalizeChannelCode, normalizeReferralCode, uuidv7 } from '@phucvi/shared-library/utils';
import { AffiliateClient } from '../clients/affiliate.client';
import { PrismaService } from '../prisma/prisma.service';
import type { ClickDto, TrackEventDto, VisitDto } from './dto';

const DAY_MS = 86_400_000;
/** Ngày/tháng tính theo giờ Việt Nam để khớp với lịch CTV nhìn thấy. */
const STATS_UTC_OFFSET = '+07:00'; // giờ Việt Nam
/** Khoảng dài hơn chừng này ngày thì mặc định gom theo tháng (cột theo ngày quá dày). */
const DAILY_MAX_DAYS = 92;
/** Số sản phẩm nhiều tương tác nhất trả về. */
const TOP_PRODUCTS = 10;
const TOP_VIEWED_PRODUCTS = 10;

export type StatsInterval = 'day' | 'month';

/** Đọc ?interval=day|month; bỏ trống thì theo độ dài khoảng thống kê. */
export function parseInterval(raw: unknown, range: { from: Date; to: Date }): StatsInterval {
  if (raw === undefined || raw === '') return range.to.getTime() - range.from.getTime() > DAILY_MAX_DAYS * DAY_MS ? 'month' : 'day';
  if (raw === 'day' || raw === 'month') return raw;
  throw AppException.validation([{ field: 'interval', messages: ['interval phải là day hoặc month'] }]);
}

type TimelineRow = { period: string; clicks: number; visitors: number; productViews: number; addToCart: number; checkoutStarts: number };

/** Gộp số lượt bấm và tương tác theo từng mốc thời gian (chỉ các mốc có dữ liệu, sắp theo thời gian). */
export function mergeTimeline(
  clicks: Array<{ period: string; clicks: number; visitors: number }>,
  events: Array<{ period: string; type: number; count: number }>,
): TimelineRow[] {
  const rows = new Map<string, TimelineRow>();
  const row = (period: string) => {
    let r = rows.get(period);
    if (!r) rows.set(period, (r = { period, clicks: 0, visitors: 0, productViews: 0, addToCart: 0, checkoutStarts: 0 }));
    return r;
  };
  for (const c of clicks) Object.assign(row(c.period), { clicks: c.clicks, visitors: c.visitors });
  for (const e of events) {
    const r = row(e.period);
    if (e.type === TrackingEventTypeCodec.toCode('PRODUCT_VIEW')) r.productViews += e.count;
    else if (e.type === TrackingEventTypeCodec.toCode('ADD_TO_CART')) r.addToCart += e.count;
    else if (e.type === TrackingEventTypeCodec.toCode('CHECKOUT_START')) r.checkoutStarts += e.count;
  }
  return [...rows.values()].sort((a, b) => a.period.localeCompare(b.period));
}

/**
 * Một dòng báo cáo nguồn cho admin: hoạt động qua link của một CTV/team trên một kênh (channelCode null = link chung không gắn kênh),
 * hoặc của khách tự vào web theo nguồn tự nhận (affiliateId null, `source` = facebook, google, direct...).
 */
export interface SourceActivityRow {
  affiliateId: string | null; channelCode: string | null; source: string | null;
  visits: number; clicks: number; visitors: number; productViews: number; addToCart: number; checkoutStarts: number;
}

type Key = { affiliateId: string | null; channelCode: string | null; source: string | null };

/**
 * Gộp lượt vào, lượt bấm và tương tác theo (CTV, kênh) hoặc (khách tự vào, nguồn); dòng nhiều lượt vào rồi lượt bấm đứng trước.
 * "Người xem" của dòng CTV lấy theo lượt bấm (như thống kê của CTV), của khách tự vào lấy theo lượt vào.
 */
export function mergeSourceRows(
  visits: Array<Key & { visits: number; visitors: number }>,
  clicks: Array<Key & { clicks: number; visitors: number }>,
  events: Array<Key & { type: number; count: number }>,
): SourceActivityRow[] {
  const rows = new Map<string, SourceActivityRow>();
  const row = (k: Key) => {
    const affiliateId = k.affiliateId ?? null;
    const channelCode = affiliateId ? k.channelCode ?? null : null;
    const source = affiliateId ? null : k.source ?? 'direct';
    const key = `${affiliateId ?? ''}|${channelCode ?? ''}|${source ?? ''}`;
    let r = rows.get(key);
    if (!r) rows.set(key, (r = { affiliateId, channelCode, source, visits: 0, clicks: 0, visitors: 0, productViews: 0, addToCart: 0, checkoutStarts: 0 }));
    return r;
  };
  for (const v of visits) {
    const r = row(v);
    r.visits += v.visits;
    if (!r.affiliateId) r.visitors += v.visitors;
  }
  for (const c of clicks) { const r = row(c); r.clicks += c.clicks; r.visitors += c.visitors; }
  for (const e of events) {
    const r = row(e);
    if (e.type === TrackingEventTypeCodec.toCode('PRODUCT_VIEW')) r.productViews += e.count;
    else if (e.type === TrackingEventTypeCodec.toCode('ADD_TO_CART')) r.addToCart += e.count;
    else if (e.type === TrackingEventTypeCodec.toCode('CHECKOUT_START')) r.checkoutStarts += e.count;
  }
  return [...rows.values()].sort((a, b) => b.visits - a.visits || b.clicks - a.clicks || b.productViews - a.productViews);
}

/** Khoảng tối đa của báo cáo nguồn (ngày). */
export const SOURCES_MAX_DAYS = 366;

/** Đọc ?from=&to= (ISO). Mặc định 30 ngày gần nhất; `to` không gồm mốc cuối. */
export function parseRange(query: Record<string, unknown>, now = new Date()): { from: Date; to: Date } {
  const parse = (raw: unknown, name: string, fallback: Date): Date => {
    if (raw === undefined || raw === '') return fallback;
    const d = new Date(String(raw));
    if (Number.isNaN(d.getTime())) throw AppException.validation([{ field: name, messages: [`${name} phải là ngày hợp lệ (ISO 8601)`] }]);
    return d;
  };
  const to = parse(query.to, 'to', now);
  const from = parse(query.from, 'from', new Date(to.getTime() - 30 * DAY_MS));
  if (from >= to) throw AppException.validation([{ field: 'from', messages: ['from phải trước to'] }]);
  if (to.getTime() - from.getTime() > 366 * DAY_MS) throw AppException.validation([{ field: 'to', messages: ['khoảng thống kê tối đa 366 ngày'] }]);
  return { from, to };
}

@Injectable()
export class TrackingService {
  private readonly logger = new Logger(TrackingService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AffiliateClient) private readonly affiliate: AffiliateClient,
  ) {}

  /**
   * Ghi nhận một lượt bấm link. Chỉ ghi khi mã thuộc CTV còn hiệu lực (affiliate xác nhận). Trả về nội dung cookie
   * để web lưu (mỗi lần bấm ghi đè cookie cũ: link bấm sau cùng thắng). Affiliate không trả lời thì 503: không có
   * xác nhận mã thì không cấp được cookie.
   */
  async recordClick(dto: ClickDto, userAgent: string | undefined) {
    const code = normalizeReferralCode(dto.code);
    const channelCode = normalizeChannelCode(dto.channel);
    if (!code) return { valid: false as const };

    let ctx;
    try {
      ctx = await this.affiliate.referralContext(code, channelCode);
    } catch (e) {
      if (e instanceof DownstreamError) throw AppException.unavailable('Chưa ghi nhận được liên kết giới thiệu, vui lòng thử lại');
      throw e;
    }
    if (!ctx.valid) return { valid: false as const };

    const visitorId = dto.visitorId ?? uuidv7();
    await this.prisma.referralClick.create({
      data: { affiliateId: ctx.affiliateId, linkId: ctx.linkId, channelCode, visitorId, landingPath: dto.landingPath, userAgent: userAgent?.slice(0, 255) },
    });
    return {
      valid: true as const,
      visitorId,
      cookie: { code: ctx.referralCode, channelCode, clickedAt: new Date().toISOString(), maxAgeDays: ctx.cookieDays },
    };
  }

  /**
   * CTV của mã khách gửi kèm (link CTV còn hạn trong trình duyệt). Không có mã hoặc mã hết hiệu lực thì null (khách tự vào).
   * Affiliate không trả lời thì ném DownstreamError để nơi gọi quyết định (không ghi nhầm thành khách tự vào).
   */
  private async affiliateOf(rawCode: string | undefined, channelCode: string | null): Promise<string | null> {
    const code = normalizeReferralCode(rawCode);
    if (!code) return null;
    const ctx = await this.affiliate.referralContext(code, channelCode);
    return ctx.valid ? ctx.affiliateId : null;
  }

  /** Ghi một lượt vào web. Chỉ để thống kê: affiliate không trả lời thì bỏ qua (`recorded:false`), không làm hỏng việc xem hàng. */
  async recordVisit(dto: VisitDto): Promise<{ recorded: boolean }> {
    const channelCode = normalizeChannelCode(dto.channel);
    try {
      const affiliateId = await this.affiliateOf(dto.code, channelCode);
      await this.prisma.visit.create({
        data: { visitorId: dto.visitorId, affiliateId, channelCode: affiliateId ? channelCode : null, source: dto.source, landingPath: dto.landingPath },
      });
      return { recorded: true };
    } catch (e) {
      if (!(e instanceof DownstreamError)) throw e;
      this.logger.warn(`Bỏ qua lượt vào: không xác nhận được mã với affiliate (${e.reason ?? e.status})`);
      return { recorded: false };
    }
  }

  /**
   * Ghi một tương tác (xem sản phẩm, thêm giỏ...). Chỉ để thống kê, không trả tiền, nên KHÔNG làm hỏng trải nghiệm mua hàng.
   * Có mã CTV còn hiệu lực thì tính cho CTV (như trước); không có mã thì ghi là khách tự vào kèm nguồn. Affiliate không trả lời thì bỏ qua.
   */
  async recordEvent(dto: TrackEventDto): Promise<{ recorded: boolean }> {
    const channelCode = normalizeChannelCode(dto.channel);
    try {
      const affiliateId = await this.affiliateOf(dto.code, channelCode);
      await this.prisma.trackingEvent.create({
        data: {
          affiliateId, visitorId: dto.visitorId, channelCode: affiliateId ? channelCode : null, source: affiliateId ? null : dto.source ?? 'direct',
          type: TrackingEventTypeCodec.toCode(dto.type as keyof typeof TrackingEventTypeCode), productId: dto.productId ?? null,
        },
      });
      return { recorded: true };
    } catch (e) {
      if (!(e instanceof DownstreamError)) throw e;
      this.logger.warn(`Bỏ qua sự kiện ${dto.type}: không xác nhận được mã với affiliate (${e.reason ?? e.status})`);
      return { recorded: false };
    }
  }

  /**
   * Báo cáo nguồn cho admin: lượt vào web, lượt bấm link, người xem duy nhất, xem sản phẩm, thêm giỏ, bắt đầu đặt hàng theo từng CTV/team và kênh,
   * trong khoảng ngày [from, to] (yyyy-mm-dd, giờ Việt Nam, gồm cả hai đầu). Chỉ là hoạt động, không phải hoa hồng.
   */
  async sourcesReport(query: Record<string, unknown>) {
    const { from, to, start, end } = parseVnDateRange(query.from, query.to, SOURCES_MAX_DAYS);
    const [visits, clicks, events] = await Promise.all([
      this.prisma.$queryRawUnsafe<Array<{ affiliate_id: string | null; channel_code: string | null; source: string | null; visits: bigint; visitors: bigint }>>(
        `SELECT affiliate_id, channel_code, CASE WHEN affiliate_id IS NULL THEN source END AS source,
                COUNT(*) AS visits, COUNT(DISTINCT visitor_id) AS visitors
           FROM visits WHERE created_at >= ? AND created_at < ?
          GROUP BY 1, 2, 3`,
        start, end,
      ),
      this.prisma.$queryRawUnsafe<Array<{ affiliate_id: string; channel_code: string | null; clicks: bigint; visitors: bigint }>>(
        `SELECT affiliate_id, channel_code, COUNT(*) AS clicks, COUNT(DISTINCT visitor_id) AS visitors
           FROM referral_clicks WHERE created_at >= ? AND created_at < ?
          GROUP BY affiliate_id, channel_code`,
        start, end,
      ),
      this.prisma.$queryRawUnsafe<Array<{ affiliate_id: string | null; channel_code: string | null; source: string | null; type: number; count: bigint }>>(
        `SELECT affiliate_id, channel_code, CASE WHEN affiliate_id IS NULL THEN source END AS source, type, COUNT(*) AS count
           FROM tracking_events WHERE created_at >= ? AND created_at < ?
          GROUP BY 1, 2, 3, 4`,
        start, end,
      ),
    ]);
    return {
      range: { from, to },
      rows: mergeSourceRows(
        visits.map((v) => ({ affiliateId: v.affiliate_id, channelCode: v.channel_code, source: v.source, visits: Number(v.visits), visitors: Number(v.visitors) })),
        clicks.map((c) => ({ affiliateId: c.affiliate_id, channelCode: c.channel_code, source: null, clicks: Number(c.clicks), visitors: Number(c.visitors) })),
        events.map((e) => ({ affiliateId: e.affiliate_id, channelCode: e.channel_code, source: e.source, type: Number(e.type), count: Number(e.count) })),
      ),
    };
  }

  /**
   * Sản phẩm được xem nhiều nhất của cả web (mọi khách, có hay không qua CTV) trong khoảng ngày [from, to] giờ Việt Nam:
   * lượt xem, người xem duy nhất, lượt thêm giỏ. Chỉ là hoạt động, không phải đơn hay doanh thu.
   */
  async productViewsReport(query: Record<string, unknown>) {
    const { from, to, start, end } = parseVnDateRange(query.from, query.to, SOURCES_MAX_DAYS);
    const [VIEW, CART] = [TrackingEventTypeCodec.toCode('PRODUCT_VIEW'), TrackingEventTypeCodec.toCode('ADD_TO_CART')];
    const rows = await this.prisma.$queryRawUnsafe<Array<{ product_id: string; views: bigint; viewers: bigint; add_to_cart: bigint }>>(
      `SELECT product_id,
              CAST(SUM(CASE WHEN type = ? THEN 1 ELSE 0 END) AS SIGNED) AS views,
              COUNT(DISTINCT CASE WHEN type = ? THEN visitor_id END) AS viewers,
              CAST(SUM(CASE WHEN type = ? THEN 1 ELSE 0 END) AS SIGNED) AS add_to_cart
         FROM tracking_events
        WHERE created_at >= ? AND created_at < ? AND product_id IS NOT NULL AND type IN (?, ?)
        GROUP BY product_id
        HAVING views > 0
        ORDER BY views DESC, add_to_cart DESC, product_id
        LIMIT ${TOP_VIEWED_PRODUCTS}`,
      VIEW, VIEW, CART, start, end, VIEW, CART,
    );
    return {
      range: { from, to },
      products: rows.map((r) => ({ productId: r.product_id, views: Number(r.views), viewers: Number(r.viewers), addToCart: Number(r.add_to_cart) })),
    };
  }

  /**
   * Thống kê tương tác của CTV đang đăng nhập: lượt bấm, người xem duy nhất, sự kiện theo kênh, diễn biến theo
   * ngày/tháng (giờ Việt Nam) và các sản phẩm được xem/thêm giỏ nhiều nhất. Chỉ là hoạt động, không phải hoa hồng.
   */
  async statsFor(userId: string, query: Record<string, unknown>) {
    const { from, to } = parseRange(query);
    const interval = parseInterval(query.interval, { from, to });
    let me;
    try {
      me = await this.affiliate.byUser(userId);
    } catch (e) {
      if (e instanceof DownstreamError) throw AppException.unavailable('Chưa lấy được thống kê, vui lòng thử lại');
      throw e;
    }
    if (!me) throw AppException.notFound('Bạn chưa đăng ký hồ sơ cộng tác viên');

    const clicks = await this.prisma.$queryRawUnsafe<Array<{ channel_code: string | null; clicks: bigint; visitors: bigint }>>(
      `SELECT channel_code, COUNT(*) AS clicks, COUNT(DISTINCT visitor_id) AS visitors
         FROM referral_clicks
        WHERE affiliate_id = ? AND created_at >= ? AND created_at < ?
        GROUP BY channel_code ORDER BY clicks DESC, channel_code`,
      me.affiliateId, from, to,
    );
    const events = await this.prisma.$queryRawUnsafe<Array<{ channel_code: string | null; type: number; count: bigint }>>(
      `SELECT channel_code, type, COUNT(*) AS count
         FROM tracking_events
        WHERE affiliate_id = ? AND created_at >= ? AND created_at < ?
        GROUP BY channel_code, type ORDER BY type, channel_code`,
      me.affiliateId, from, to,
    );
    const total = await this.prisma.$queryRawUnsafe<Array<{ clicks: bigint; visitors: bigint }>>(
      `SELECT COUNT(*) AS clicks, COUNT(DISTINCT visitor_id) AS visitors
         FROM referral_clicks WHERE affiliate_id = ? AND created_at >= ? AND created_at < ?`,
      me.affiliateId, from, to,
    );

    // interval chỉ là 'day' | 'month' (đã kiểm tra), ghép vào SQL an toàn.
    // Giờ Việt Nam bằng độ lệch cố định (không đổi giờ mùa hè; hosting có thể chưa nạp bảng múi giờ của MariaDB).
    const fmt = interval === 'day' ? '%Y-%m-%d' : '%Y-%m';
    const bucket = `DATE_FORMAT(CONVERT_TZ(created_at, '+00:00', '${STATS_UTC_OFFSET}'), '${fmt}')`;
    const clickTimeline = await this.prisma.$queryRawUnsafe<Array<{ period: string; clicks: bigint; visitors: bigint }>>(
      `SELECT ${bucket} AS period, COUNT(*) AS clicks, COUNT(DISTINCT visitor_id) AS visitors
         FROM referral_clicks
        WHERE affiliate_id = ? AND created_at >= ? AND created_at < ?
        GROUP BY 1`,
      me.affiliateId, from, to,
    );
    const eventTimeline = await this.prisma.$queryRawUnsafe<Array<{ period: string; type: number; count: bigint }>>(
      `SELECT ${bucket} AS period, type, COUNT(*) AS count
         FROM tracking_events
        WHERE affiliate_id = ? AND created_at >= ? AND created_at < ?
        GROUP BY 1, type`,
      me.affiliateId, from, to,
    );
    const [VIEW, CART] = [TrackingEventTypeCodec.toCode('PRODUCT_VIEW'), TrackingEventTypeCodec.toCode('ADD_TO_CART')];
    const products = await this.prisma.$queryRawUnsafe<Array<{ product_id: string; views: bigint; add_to_cart: bigint }>>(
      `SELECT product_id,
              CAST(SUM(CASE WHEN type = ? THEN 1 ELSE 0 END) AS SIGNED) AS views,
              CAST(SUM(CASE WHEN type = ? THEN 1 ELSE 0 END) AS SIGNED) AS add_to_cart
         FROM tracking_events
        WHERE affiliate_id = ? AND created_at >= ? AND created_at < ? AND product_id IS NOT NULL
        GROUP BY product_id
        ORDER BY SUM(CASE WHEN type IN (?, ?) THEN 1 ELSE 0 END) DESC, add_to_cart DESC, product_id
        LIMIT ${TOP_PRODUCTS}`,
      VIEW, CART, me.affiliateId, from, to, VIEW, CART,
    );

    return {
      range: { from, to },
      interval,
      timeline: mergeTimeline(
        clickTimeline.map((r) => ({ period: r.period, clicks: Number(r.clicks), visitors: Number(r.visitors) })),
        eventTimeline.map((r) => ({ period: r.period, type: Number(r.type), count: Number(r.count) })),
      ),
      topProducts: products.map((r) => ({ productId: r.product_id, views: Number(r.views), addToCart: Number(r.add_to_cart) })),
      clicks: {
        total: Number(total[0]?.clicks ?? 0),
        uniqueVisitors: Number(total[0]?.visitors ?? 0),
        byChannel: clicks.map((r) => ({ channelCode: r.channel_code, clicks: Number(r.clicks), visitors: Number(r.visitors) })),
      },
      events: events.map((r) => ({ channelCode: r.channel_code, type: TrackingEventTypeCodec.toName(r.type), count: Number(r.count) })),
    };
  }
}
