import { Inject, Injectable, Logger } from '@nestjs/common';
import { AppException } from '@phucvi/shared-library/api';
import { TeamPeriodStatusCodec, TeamPeriodTypeCodec, type TeamPeriodType } from '@phucvi/shared-library/contracts';
import { DownstreamError } from '@phucvi/shared-library/http';
import { calculateCommission, toDateOnly, toSafeNumber, toVnDateString } from '@phucvi/shared-library/utils';
import type { TeamPeriod } from '../../generated/client';
import { OrderingClient, type TeamRevenue } from '../clients/ordering.client';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateTeamPeriodDto, PayTeamPeriodDto, UpdateTeamPeriodDto } from './dto';
import { MoneyNotifier } from './money-notifier';
import { canFinalize, periodLabel, periodRange, periodsOverlap } from './team-period-rules';

const OPEN = TeamPeriodStatusCodec.toCode('OPEN');
const FINALIZED = TeamPeriodStatusCodec.toCode('FINALIZED');
const PAID = TeamPeriodStatusCodec.toCode('PAID');

/**
 * Hoa hồng của Team Kinh Doanh theo kỳ: admin đặt % từ đầu kỳ (tháng / quý / năm); trong kỳ doanh thu (đơn hoàn tất) lấy trực tiếp
 * từ ordering; hết kỳ admin chốt (ghi lại số đơn, doanh thu, số tiền) rồi đánh dấu đã chi.
 */
@Injectable()
export class TeamPeriodsService {
  private readonly logger = new Logger('TeamPeriods');

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(OrderingClient) private readonly ordering: OrderingClient,
    @Inject(MoneyNotifier) private readonly money: MoneyNotifier,
  ) {}

  /**
   * Dạng trả ra. Kỳ chưa chốt: số đơn và doanh thu tính đến hiện tại (`live`); số tiền dự kiến chỉ trả cho admin
   * (team không thấy hoa hồng dự kiến, như CTV). Không lấy được doanh thu thì để null kèm `revenueUnavailable`.
   */
  private view(p: TeamPeriod, live: TeamRevenue | null | undefined, forAdmin: boolean, today: string) {
    const type = TeamPeriodTypeCodec.toName(p.periodType) as TeamPeriodType;
    const start = toDateOnly(p.periodStart);
    const end = toDateOnly(p.periodEnd);
    const open = p.status === OPEN;
    const orders = open ? live?.orders ?? null : p.orderCount;
    const revenue = open ? live?.revenue ?? null : p.revenueAmount === null ? null : Number(p.revenueAmount);
    return {
      id: p.id, affiliateId: p.affiliateId, periodType: type, label: periodLabel(type, start), periodStart: start, periodEnd: end,
      rateBps: p.rateBps, status: TeamPeriodStatusCodec.toName(p.status),
      orderCount: orders, revenue, amount: p.amount === null ? null : Number(p.amount),
      ...(forAdmin && open && revenue !== null ? { estimatedAmount: calculateCommission(revenue, p.rateBps) } : {}),
      revenueUnavailable: open && live === null,
      /** Kỳ đang chạy hoặc chưa tới. */
      state: today < start ? 'UPCOMING' : today <= end ? 'RUNNING' : 'ENDED',
      canFinalize: open && canFinalize(end, today),
      finalizedAt: p.finalizedAt, paidAt: p.paidAt, paymentReference: p.paymentReference, note: p.note, createdAt: p.createdAt,
    };
  }

  /** Doanh thu hiện tại của các kỳ chưa chốt. Ordering lỗi thì null (vẫn hiện danh sách kỳ). */
  private async liveRevenue(periods: TeamPeriod[]): Promise<Map<string, TeamRevenue> | null> {
    const open = periods.filter((p) => p.status === OPEN);
    if (!open.length) return new Map();
    try {
      return await this.ordering.teamRevenue(open.map((p) => ({ key: p.id, affiliateId: p.affiliateId, from: toDateOnly(p.periodStart), to: toDateOnly(p.periodEnd) })));
    } catch (e) {
      if (!(e instanceof DownstreamError)) throw e;
      this.logger.warn(`Không lấy được doanh thu kỳ của team từ ordering (${e.reason ?? e.status})`);
      return null;
    }
  }

  private async views(periods: TeamPeriod[], forAdmin: boolean) {
    const live = await this.liveRevenue(periods);
    const today = toVnDateString(new Date());
    return periods.map((p) => this.view(p, live === null ? null : live.get(p.id), forAdmin, today));
  }

  /** Các kỳ của một team, kỳ mới nhất trước. */
  async listForAffiliate(affiliateId: string, forAdmin: boolean) {
    const periods = await this.prisma.teamPeriod.findMany({ where: { affiliateId }, orderBy: { periodStart: 'desc' } });
    return this.views(periods, forAdmin);
  }

  /** Admin xem mọi kỳ theo trạng thái (vd các kỳ OPEN để biết kỳ nào đã hết, cần chốt). */
  async listAll(status?: unknown) {
    const where = typeof status === 'string' && TeamPeriodStatusCodec.has(status) ? { status: TeamPeriodStatusCodec.toCode(status) } : {};
    const periods = await this.prisma.teamPeriod.findMany({ where, orderBy: [{ periodEnd: 'asc' }], take: 200 });
    return this.views(periods, true);
  }

  private async findOrThrow(id: string): Promise<TeamPeriod> {
    const p = await this.prisma.teamPeriod.findUnique({ where: { id } });
    if (!p) throw AppException.notFound('Không tìm thấy kỳ hoa hồng');
    return p;
  }

  private async one(p: TeamPeriod) {
    return (await this.views([p], true))[0];
  }

  async create(adminId: string, dto: CreateTeamPeriodDto) {
    const affiliate = await this.prisma.affiliate.findUnique({ where: { id: dto.affiliateId }, select: { isTeam: true } });
    if (!affiliate) throw AppException.notFound('Không tìm thấy cộng tác viên');
    if (!affiliate.isTeam) throw AppException.businessRule('Chỉ đặt hoa hồng theo kỳ cho tài khoản Team Kinh Doanh (đổi vai trò ở mục Tài khoản)');
    const type = dto.periodType as TeamPeriodType;
    const range = periodRange(type, dto.periodStart);
    if (!range) {
      const hint = type === 'YEAR' ? 'ngày 1/1' : type === 'QUARTER' ? 'ngày 1 của tháng 1, 4, 7 hoặc 10' : 'ngày 1 của tháng';
      throw AppException.validation([{ field: 'periodStart', messages: [`Ngày đầu kỳ phải là ${hint}`] }]);
    }
    const existing = await this.prisma.teamPeriod.findMany({ where: { affiliateId: dto.affiliateId }, select: { periodType: true, periodStart: true, periodEnd: true } });
    const clash = existing.find((e) => periodsOverlap(range, { start: toDateOnly(e.periodStart), end: toDateOnly(e.periodEnd) }));
    if (clash) {
      const label = periodLabel(TeamPeriodTypeCodec.toName(clash.periodType) as TeamPeriodType, toDateOnly(clash.periodStart));
      throw AppException.conflict(`Kỳ này trùng thời gian với kỳ đã đặt (${label})`);
    }
    try {
      const created = await this.prisma.teamPeriod.create({
        data: {
          affiliateId: dto.affiliateId, periodType: TeamPeriodTypeCodec.toCode(type), periodStart: new Date(range.start), periodEnd: new Date(range.end),
          rateBps: dto.rateBps, note: dto.note || null, createdBy: adminId,
        },
      });
      return this.one(created);
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') throw AppException.conflict('Team đã có kỳ bắt đầu từ ngày này');
      throw e;
    }
  }

  async update(id: string, dto: UpdateTeamPeriodDto) {
    const p = await this.findOrThrow(id);
    if (p.status !== OPEN) throw AppException.businessRule('Kỳ đã chốt, không sửa được tỷ lệ');
    const updated = await this.prisma.teamPeriod.update({
      where: { id }, data: { ...(dto.rateBps !== undefined ? { rateBps: dto.rateBps } : {}), ...(dto.note !== undefined ? { note: dto.note || null } : {}) },
    });
    return this.one(updated);
  }

  async remove(id: string) {
    const p = await this.findOrThrow(id);
    if (p.status !== OPEN) throw AppException.businessRule('Kỳ đã chốt, không xóa được');
    await this.prisma.teamPeriod.delete({ where: { id } });
    return { deleted: true as const };
  }

  /** Chốt kỳ đã kết thúc: ghi lại số đơn, doanh thu và số tiền = floor(doanh thu x tỷ lệ). Ordering lỗi thì báo thử lại (không chốt bằng số thiếu). */
  async finalize(adminId: string, id: string) {
    const p = await this.findOrThrow(id);
    if (p.status !== OPEN) throw AppException.businessRule('Kỳ này đã được chốt');
    const end = toDateOnly(p.periodEnd);
    if (!canFinalize(end, toVnDateString(new Date()))) throw AppException.businessRule('Chỉ chốt được sau khi kỳ đã kết thúc');
    let revenue: TeamRevenue | undefined;
    try {
      revenue = (await this.ordering.teamRevenue([{ key: p.id, affiliateId: p.affiliateId, from: toDateOnly(p.periodStart), to: end }])).get(p.id);
    } catch (e) {
      if (e instanceof DownstreamError) throw AppException.unavailable('Không lấy được doanh thu từ đơn hàng, vui lòng thử lại');
      throw e;
    }
    const r = revenue ?? { orders: 0, revenue: 0 };
    const amount = calculateCommission(r.revenue, p.rateBps);
    // Chỉ chốt khi vẫn OPEN (hai admin bấm cùng lúc thì một người thắng).
    const { count } = await this.prisma.teamPeriod.updateMany({
      where: { id, status: OPEN },
      data: { status: FINALIZED, orderCount: r.orders, revenueAmount: BigInt(r.revenue), amount: BigInt(amount), finalizedAt: new Date(), finalizedBy: adminId },
    });
    if (count === 0) throw AppException.businessRule('Kỳ này đã được chốt');
    return this.one(await this.findOrThrow(id));
  }

  /** Đánh dấu đã chi tiền hoa hồng của kỳ đã chốt. */
  async pay(adminId: string, id: string, dto: PayTeamPeriodDto) {
    const p = await this.findOrThrow(id);
    if (p.status !== FINALIZED) throw AppException.businessRule(p.status === PAID ? 'Kỳ này đã được chi' : 'Cần chốt kỳ trước khi chi');
    const paidAt = new Date();
    const paymentReference = dto.paymentReference || null;
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.teamPeriod.updateMany({
        where: { id, status: FINALIZED },
        data: { status: PAID, paidAt, paidBy: adminId, paymentReference, ...(dto.note !== undefined ? { note: dto.note || null } : {}) },
      });
      if (count === 0) throw AppException.businessRule('Kỳ này đã được chi');
      // Thư báo cho team (user service gửi sau khi transaction ghi xong).
      const team = await tx.affiliate.findUnique({ where: { id: p.affiliateId }, select: { userId: true } });
      if (team) {
        await this.money.payoutPaid(tx, {
          kind: 'TEAM_PERIOD', referenceId: p.id, affiliateId: p.affiliateId, userId: team.userId,
          amount: toSafeNumber(p.amount ?? 0n), adjustmentAmount: 0,
          periodLabel: periodLabel(TeamPeriodTypeCodec.toName(p.periodType) as TeamPeriodType, toDateOnly(p.periodStart)),
          paymentReference, paidAt: paidAt.toISOString(),
        });
      }
    });
    return this.one(await this.findOrThrow(id));
  }
}
