import { Inject, Injectable } from '@nestjs/common';
import { AppException } from '@phucvi/shared-library/api';
import type { AuthUser } from '@phucvi/shared-library/auth';
import { AffiliateStatusCodec, EventTypes, type AffiliateStatus } from '@phucvi/shared-library/contracts';
import { PrismaCrudService } from '@phucvi/shared-library/crud';
import { OutboxService } from '@phucvi/shared-library/messaging';
import { normalizeVnPhone, suggestReferralCode } from '@phucvi/shared-library/utils';
import type { Request } from 'express';
import type { Affiliate, Prisma } from '../../generated/client';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../referral/settings.service';
import { ID_CARD_SIDES, IdCardService, SIDE_LABEL, type IdCardSide } from './id-card.service';
import type { ApproveDto, CreateProfileDto, NoteDto, UpdateAffiliateAdminDto, UpdateProfileDto } from './dto';

export const AFFILIATES_SERVICE = Symbol('AFFILIATES_SERVICE');

const dateOnly = (d: Date | null): string | null => (d ? d.toISOString().slice(0, 10) : null);
const toDate = (s: string): Date => new Date(`${s}T00:00:00Z`);

/** Trạng thái CTV: PENDING -> ACTIVE | REJECTED; ACTIVE <-> SUSPENDED. REJECTED là trạng thái cuối. */
export const AFFILIATE_TRANSITIONS: Record<AffiliateStatus, readonly AffiliateStatus[]> = {
  PENDING: ['ACTIVE', 'REJECTED'],
  ACTIVE: ['SUSPENDED'],
  SUSPENDED: ['ACTIVE'],
  REJECTED: [],
};

/** Đọc kèm người giới thiệu (họ tên, mã) để hiển thị. */
export const AFFILIATE_INCLUDE = { referredBy: { select: { fullName: true, referralCode: true } } } as const;
type AffiliateWithReferrer = Affiliate & { referredBy?: { fullName: string; referralCode: string } | null };

export const toAffiliateView = (a: AffiliateWithReferrer) => ({
  id: a.id,
  userId: a.userId,
  fullName: a.fullName,
  phone: a.phone,
  referralCode: a.referralCode,
  status: AffiliateStatusCodec.toName(a.status),
  /** Team Kinh Doanh: hoa hồng theo kỳ (% doanh thu), không theo từng đơn. */
  isTeam: a.isTeam,
  contractStart: dateOnly(a.contractStart),
  contractEnd: dateOnly(a.contractEnd),
  commissionRateBps: a.commissionRateBps,
  bankName: a.bankName,
  bankAccountNo: a.bankAccountNo,
  bankAccountHolder: a.bankAccountHolder,
  idNumber: a.idNumber,
  socialUrl: a.socialUrl,
  /** Đã có ảnh CCCD mặt trước/mặt sau chưa (ảnh chỉ xem qua API riêng, không có đường dẫn công khai). */
  idCard: { front: !!a.idCardFront, back: !!a.idCardBack },
  /** Người giới thiệu (null = tự đăng ký). */
  referrer: a.referredBy ? { fullName: a.referredBy.fullName, referralCode: a.referredBy.referralCode } : null,
  approvedAt: a.approvedAt,
  note: a.note,
  createdAt: a.createdAt,
});

function assertContractRange(start: string | null | undefined, end: string | null | undefined): void {
  if (start && end && end < start) {
    throw AppException.validation([{ field: 'contractEnd', messages: ['ngày kết thúc phải từ ngày bắt đầu trở đi'] }]);
  }
}

@Injectable()
export class AffiliatesService extends PrismaCrudService<Affiliate, never, UpdateAffiliateAdminDto> {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
    @Inject(SettingsService) private readonly settings: SettingsService,
    @Inject(IdCardService) private readonly idCards: IdCardService,
  ) {
    super(prisma.affiliate, {
      label: 'Cộng tác viên',
      sortableFields: ['createdAt', 'fullName', 'referralCode', 'status'],
      filterableFields: { status: { codec: AffiliateStatusCodec }, createdAt: 'date' },
      searchableFields: ['fullName', 'phone', 'referralCode'],
      include: AFFILIATE_INCLUDE,
    });
  }

  protected override toResponse(a: AffiliateWithReferrer) {
    return toAffiliateView(a);
  }

  // ───────── CTV tự quản lý hồ sơ ─────────

  async getMineOrThrow(userId: string): Promise<AffiliateWithReferrer> {
    const mine = await this.prisma.affiliate.findUnique({ where: { userId }, include: AFFILIATE_INCLUDE });
    if (!mine) throw AppException.notFound('Bạn chưa đăng ký hồ sơ cộng tác viên');
    return mine;
  }

  async getMine(userId: string) {
    return toAffiliateView(await this.getMineOrThrow(userId));
  }

  /**
   * CTV lập hồ sơ. Ảnh CCCD hai mặt phải tải lên trước (PUT /me/affiliate/id-card/:side). Mã giới thiệu của CTV luôn
   * do hệ thống tự sinh từ họ tên (trùng thì thử lại với số khác). Nhập mã người giới thiệu thì mã đó phải thuộc một CTV
   * đang hoạt động.
   */
  async createProfile(user: AuthUser, dto: CreateProfileDto) {
    const phone = normalizeVnPhone(dto.phone)!; // đã kiểm tra ở DTO
    const missing = [];
    for (const side of ID_CARD_SIDES) if (!(await this.idCards.has(user.id, side))) missing.push(SIDE_LABEL[side]);
    if (missing.length) throw AppException.validation([{ field: 'idCard', messages: [`Thiếu ảnh CCCD ${missing.join(' và ')}`] }]);
    let referredById: string | null = null;
    if (dto.referrerCode) {
      const referrer = await this.prisma.affiliate.findUnique({ where: { referralCode: dto.referrerCode }, select: { id: true, userId: true, status: true } });
      if (!referrer || referrer.status !== AffiliateStatusCodec.toCode('ACTIVE') || referrer.userId === user.id) {
        throw AppException.validation([{ field: 'referrerCode', messages: ['Mã người giới thiệu không tồn tại hoặc chưa hoạt động'] }]);
      }
      referredById = referrer.id;
    }
    const rate = await this.settings.defaultRateBps();
    for (let attempt = 1; ; attempt++) {
      const referralCode = suggestReferralCode(dto.fullName);
      try {
        const created = await this.prisma.$transaction(async (tx) => {
          const a = await tx.affiliate.create({
            data: {
              userId: user.id, fullName: dto.fullName, phone, referralCode,
              status: AffiliateStatusCodec.toCode('PENDING'), commissionRateBps: rate,
              bankName: dto.bankName, bankAccountNo: dto.bankAccountNo, bankAccountHolder: dto.bankAccountHolder,
              idNumber: dto.idNumber, socialUrl: dto.socialUrl || null,
              idCardFront: await this.idCards.fileName(user.id, 'front'), idCardBack: await this.idCards.fileName(user.id, 'back'),
              referredById, isTeam: user.role === 'TEAM',
            },
            include: AFFILIATE_INCLUDE,
          });
          await this.emitStatus(tx, a, null, 'PENDING');
          return a;
        });
        return toAffiliateView(created);
      } catch (e) {
        const codeTaken = (e as { code?: string }).code === 'P2002' && JSON.stringify((e as { meta?: { target?: unknown } }).meta?.target ?? '').includes('referral_code');
        if (codeTaken && attempt < 8) continue;
        throw this.uniqueViolation(e);
      }
    }
  }

  /** CTV tải (hoặc tải lại) ảnh CCCD một mặt; đã có hồ sơ thì cập nhật luôn vào hồ sơ. */
  async uploadIdCard(userId: string, side: IdCardSide, req: Request) {
    const name = await this.idCards.save(userId, side, req);
    const mine = await this.prisma.affiliate.findUnique({ where: { userId } });
    if (mine) await this.prisma.affiliate.update({ where: { id: mine.id }, data: side === 'front' ? { idCardFront: name } : { idCardBack: name } });
    return { side, uploaded: true };
  }

  /** Admin xem ảnh CCCD của một CTV. */
  async openIdCardOf(affiliateId: string, side: IdCardSide) {
    this.assertId(affiliateId);
    const a = await this.prisma.affiliate.findUnique({ where: { id: affiliateId }, select: { userId: true } });
    if (!a) throw AppException.notFound('Cộng tác viên không tồn tại');
    return this.idCards.open(a.userId, side);
  }

  async updateMine(userId: string, dto: UpdateProfileDto) {
    const mine = await this.getMineOrThrow(userId);
    const updated = await this.prisma.affiliate.update({
      where: { id: mine.id },
      data: {
        fullName: dto.fullName, bankName: dto.bankName, bankAccountNo: dto.bankAccountNo, bankAccountHolder: dto.bankAccountHolder,
        socialUrl: dto.socialUrl === undefined ? undefined : dto.socialUrl || null,
      },
      include: AFFILIATE_INCLUDE,
    });
    return toAffiliateView(updated);
  }

  // ───────── Admin ─────────

  async approve(id: string, dto: ApproveDto) {
    assertContractRange(dto.contractStart, dto.contractEnd);
    // Không chỉ định tỷ lệ riêng: áp tỷ lệ mặc định hiện hành (không giữ tỷ lệ cũ lúc đăng ký).
    const rate = dto.commissionRateBps ?? (await this.settings.defaultRateBps());
    return this.transition(id, 'ACTIVE', {
      approvedAt: new Date(),
      contractStart: toDate(dto.contractStart),
      contractEnd: dto.contractEnd ? toDate(dto.contractEnd) : null,
      commissionRateBps: rate,
      ...(dto.note !== undefined ? { note: dto.note } : {}),
    });
  }

  reject(id: string, dto: NoteDto) {
    return this.transition(id, 'REJECTED', dto.note !== undefined ? { note: dto.note } : {});
  }

  suspend(id: string, dto: NoteDto) {
    return this.transition(id, 'SUSPENDED', dto.note !== undefined ? { note: dto.note } : {});
  }

  reactivate(id: string, dto: NoteDto) {
    return this.transition(id, 'ACTIVE', dto.note !== undefined ? { note: dto.note } : {});
  }

  /** Admin chỉnh hợp đồng, tỷ lệ, ghi chú. Tỷ lệ mới chỉ áp cho đơn đặt SAU đó (đơn cũ đã chốt snapshot). */
  override async update(id: string, dto: UpdateAffiliateAdminDto) {
    const current = await this.findOrThrow(id);
    assertContractRange(dto.contractStart ?? dateOnly(current.contractStart), dto.contractEnd ?? dateOnly(current.contractEnd));
    const updated = await this.prisma.affiliate.update({
      where: { id },
      data: {
        commissionRateBps: dto.commissionRateBps, note: dto.note,
        contractStart: dto.contractStart ? toDate(dto.contractStart) : undefined,
        contractEnd: dto.contractEnd ? toDate(dto.contractEnd) : undefined,
      },
      include: AFFILIATE_INCLUDE,
    });
    return toAffiliateView(updated);
  }

  private async transition(id: string, to: AffiliateStatus, data: Prisma.AffiliateUpdateManyMutationInput) {
    const target = await this.findOrThrow(id);
    const from = AffiliateStatusCodec.toName(target.status);
    if (!AFFILIATE_TRANSITIONS[from].includes(to)) {
      throw AppException.businessRule(`Không thể chuyển cộng tác viên từ ${from} sang ${to}`);
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      // Nguyên tử: chỉ đổi nếu trạng thái vẫn là `from`, tránh hai admin thao tác cùng lúc.
      const claimed = await tx.affiliate.updateMany({
        where: { id, status: target.status }, data: { ...data, status: AffiliateStatusCodec.toCode(to) },
      });
      if (claimed.count === 0) throw AppException.conflict('Trạng thái cộng tác viên vừa được thay đổi, vui lòng tải lại');
      const fresh = await tx.affiliate.findUniqueOrThrow({ where: { id }, include: AFFILIATE_INCLUDE });
      await this.emitStatus(tx, fresh, from, to);
      return fresh;
    });
    return toAffiliateView(updated);
  }

  private emitStatus(tx: Prisma.TransactionClient, a: Affiliate, from: AffiliateStatus | null, to: AffiliateStatus) {
    return this.outbox.add('affiliate', tx, {
      type: EventTypes.AFFILIATE_STATUS_CHANGED, aggregateType: 'Affiliate', aggregateId: a.id,
      payload: { affiliateId: a.id, userId: a.userId, fromStatus: from, toStatus: to },
    });
  }

  private uniqueViolation(e: unknown): unknown {
    const err = e as { code?: string; meta?: { target?: unknown } };
    if (err.code !== 'P2002') return e;
    const target = JSON.stringify(err.meta?.target ?? '');
    if (target.includes('phone')) return AppException.conflict('Số điện thoại đã được đăng ký cho cộng tác viên khác');
    if (target.includes('id_number')) return AppException.conflict('Số CCCD đã được đăng ký cho cộng tác viên khác');
    return AppException.conflict('Bạn đã có hồ sơ cộng tác viên');
  }
}
