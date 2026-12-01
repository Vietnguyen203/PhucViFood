import { Inject, Injectable } from '@nestjs/common';
import { AppException } from '@phucvi/shared-library/api';
import { AdjustmentStatusCodec, AffiliateStatusCodec, CommissionStatusCodec, PayoutRequestStatusCodec } from '@phucvi/shared-library/contracts';
import { PrismaCrudService } from '@phucvi/shared-library/crud';
import { toSafeNumber } from '@phucvi/shared-library/utils';
import type { Affiliate, PayoutRequest, Prisma } from '../../generated/client';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../referral/settings.service';
import type { ApprovePayoutRequestDto, CreatePayoutRequestDto, RejectPayoutRequestDto } from './dto';
import { PayoutsService } from './payouts.service';
import { availableBalance, checkRequest, hasPaymentInfo, type BlockReason } from './payout-request-rules';

export const PAYOUT_REQUESTS_SERVICE = Symbol('PAYOUT_REQUESTS_SERVICE');

const isUnique = (e: unknown) => (e as { code?: string }).code === 'P2002';

export const toPayoutRequestView = (r: PayoutRequest) => ({
  id: r.id,
  affiliateId: r.affiliateId,
  /** Số dư rút được lúc gửi yêu cầu (chỉ để tham khảo; đợt chi lấy số thật lúc duyệt). */
  amount: toSafeNumber(r.amount),
  status: PayoutRequestStatusCodec.toName(r.status),
  note: r.note,
  bank: { name: r.bankName, accountNo: r.bankAccountNo, accountHolder: r.bankAccountHolder },
  rejectReason: r.rejectReason,
  handledAt: r.handledAt,
  payoutId: r.payoutId,
  createdAt: r.createdAt,
});

type Db = Pick<Prisma.TransactionClient, 'commission' | 'adjustment' | 'payoutRequest'>;

/**
 * CTV yêu cầu rút hoa hồng khi số dư đạt mức tối thiểu (admin cài, `min_payout_amount`, mặc định 100.000đ).
 * Số dư rút được = hoa hồng đã xác nhận chưa chi - khoản trừ chờ. Mỗi CTV một yêu cầu chờ; admin duyệt thì tạo đợt chi trả
 * (gom mọi hoa hồng đã xác nhận), từ chối thì ghi lý do.
 */
@Injectable()
export class PayoutRequestsService extends PrismaCrudService<PayoutRequest> {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SettingsService) private readonly settings: SettingsService,
    @Inject(PayoutsService) private readonly payouts: PayoutsService,
  ) {
    super(prisma.payoutRequest, {
      label: 'Yêu cầu rút tiền',
      sortableFields: ['createdAt', 'amount', 'handledAt'],
      defaultSort: '-createdAt',
      filterableFields: { status: { codec: PayoutRequestStatusCodec }, affiliateId: 'uuid' },
    });
  }

  protected override toResponse(r: PayoutRequest) {
    return toPayoutRequestView(r);
  }

  /** Số dư và điều kiện rút của một CTV (dùng cả cho màn hình CTV lẫn kiểm tra lại khi gửi/duyệt). */
  private async balanceOf(db: Db, a: Affiliate, min: bigint) {
    const [conf, adj, open] = await Promise.all([
      db.commission.aggregate({ where: { affiliateId: a.id, status: CommissionStatusCodec.toCode('CONFIRMED'), payoutId: null }, _sum: { amount: true } }),
      db.adjustment.aggregate({ where: { affiliateId: a.id, status: AdjustmentStatusCodec.toCode('PENDING') }, _sum: { amount: true } }),
      db.payoutRequest.findFirst({ where: { affiliateId: a.id, status: PayoutRequestStatusCodec.toCode('PENDING') } }),
    ]);
    const confirmed = conf._sum.amount ?? 0n;
    const pendingAdjustments = adj._sum.amount ?? 0n;
    const available = availableBalance(confirmed, pendingAdjustments);
    const check = checkRequest({ status: AffiliateStatusCodec.toName(a.status), hasOpenRequest: !!open, hasPaymentInfo: hasPaymentInfo(a), available, min });
    return { confirmed, pendingAdjustments, available, open, check };
  }

  /** Màn hình CTV: số dư, mức tối thiểu, có rút được không (và vì sao chưa), yêu cầu đang chờ. */
  async balance(a: Affiliate) {
    const min = BigInt(await this.settings.minPayoutAmount());
    const b = await this.balanceOf(this.prisma, a, min);
    return {
      confirmedAmount: toSafeNumber(b.confirmed),
      pendingAdjustmentAmount: toSafeNumber(b.pendingAdjustments),
      availableAmount: toSafeNumber(b.available),
      minPayoutAmount: toSafeNumber(min),
      canRequest: b.check.ok,
      blockedReason: (b.check.ok ? null : b.check.reason) as BlockReason | null,
      blockedMessage: b.check.ok ? null : b.check.message,
      openRequest: b.open ? toPayoutRequestView(b.open) : null,
    };
  }

  /** CTV gửi yêu cầu rút. Kiểm tra lại số dư trong transaction; hai lần bấm cùng lúc thì lần sau thua ở chỉ mục duy nhất. */
  async submit(a: Affiliate, dto: CreatePayoutRequestDto) {
    const min = BigInt(await this.settings.minPayoutAmount());
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const fresh = await tx.affiliate.findUniqueOrThrow({ where: { id: a.id } }); // hồ sơ mới nhất (trạng thái, ngân hàng)
        const b = await this.balanceOf(tx, fresh, min);
        if (!b.check.ok) throw AppException.businessRule(b.check.message);
        return tx.payoutRequest.create({
          data: {
            affiliateId: a.id, amount: b.available, note: dto.note || null,
            bankName: fresh.bankName!, bankAccountNo: fresh.bankAccountNo!, bankAccountHolder: fresh.bankAccountHolder!,
          },
        });
      });
      return toPayoutRequestView(created);
    } catch (e) {
      if (isUnique(e)) throw AppException.businessRule('Bạn đang có một yêu cầu rút tiền chờ xử lý');
      throw e;
    }
  }

  /** CTV hủy yêu cầu của mình khi còn chờ. */
  async cancel(a: Affiliate, id: string) {
    this.assertId(id);
    const done = await this.prisma.payoutRequest.updateMany({
      where: { id, affiliateId: a.id, status: PayoutRequestStatusCodec.toCode('PENDING') },
      data: { status: PayoutRequestStatusCodec.toCode('CANCELLED'), handledAt: new Date() },
    });
    if (done.count === 0) {
      await this.findOrThrow(id, { affiliateId: a.id }); // không phải của mình hoặc không có: 404
      throw AppException.businessRule('Yêu cầu này đã được xử lý, không thể hủy');
    }
    return this.findOne(id, { affiliateId: a.id });
  }

  /**
   * Admin duyệt = chi trả: tạo đợt chi gom mọi hoa hồng đã xác nhận của CTV và đóng yêu cầu, trong một transaction.
   * Kiểm tra lại số dư với mức tối thiểu hiện hành (hoa hồng có thể vừa bị hủy vì đơn hoàn); không đủ thì admin từ chối yêu cầu.
   */
  async approve(id: string, adminId: string, dto: ApprovePayoutRequestDto) {
    this.assertId(id);
    const min = BigInt(await this.settings.minPayoutAmount());
    const payout = await this.prisma.$transaction(async (tx) => {
      const req = await tx.payoutRequest.findUnique({ where: { id } });
      if (!req) throw AppException.notFound('Yêu cầu rút tiền không tồn tại');
      if (req.status !== PayoutRequestStatusCodec.toCode('PENDING')) throw AppException.businessRule('Yêu cầu này đã được xử lý');
      const affiliate = await tx.affiliate.findUniqueOrThrow({ where: { id: req.affiliateId } });
      const { available } = await this.balanceOf(tx, affiliate, min);
      if (available <= 0n || available < min) {
        throw AppException.businessRule(`Số dư rút được hiện chỉ còn ${available.toLocaleString('vi-VN')}đ, thấp hơn mức tối thiểu ${min.toLocaleString('vi-VN')}đ. Hãy từ chối yêu cầu hoặc đợi thêm hoa hồng được xác nhận`);
      }
      // createPayoutIn đóng luôn yêu cầu chờ của CTV này thành APPROVED và gắn đợt chi.
      return this.payouts.createPayoutIn(tx, adminId, { affiliateId: req.affiliateId, paymentReference: dto.paymentReference, note: dto.note });
    });
    return { request: await this.findOne(id), payoutId: payout.id };
  }

  async reject(id: string, adminId: string, dto: RejectPayoutRequestDto) {
    this.assertId(id);
    const done = await this.prisma.payoutRequest.updateMany({
      where: { id, status: PayoutRequestStatusCodec.toCode('PENDING') },
      data: { status: PayoutRequestStatusCodec.toCode('REJECTED'), handledBy: adminId, handledAt: new Date(), rejectReason: dto.reason },
    });
    if (done.count === 0) {
      await this.findOrThrow(id); // không có: 404
      throw AppException.businessRule('Yêu cầu này đã được xử lý');
    }
    return this.findOne(id);
  }

  /** Danh sách cho admin: kèm tên, mã giới thiệu và SĐT của CTV để biết yêu cầu của ai. */
  override async list(query: Record<string, unknown>, scope?: Record<string, unknown>) {
    const page = await super.list(query, scope);
    const ids = [...new Set(page.items.map((r: { affiliateId: string }) => r.affiliateId))];
    if (ids.length === 0) return page;
    const owners = await this.prisma.affiliate.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true, referralCode: true, phone: true } });
    const byId = new Map(owners.map((o) => [o.id, o]));
    for (const r of page.items as Array<Record<string, unknown>>) {
      const o = byId.get(r.affiliateId as string);
      r.affiliate = o ? { fullName: o.fullName, referralCode: o.referralCode, phone: o.phone } : null;
    }
    return page;
  }
}
