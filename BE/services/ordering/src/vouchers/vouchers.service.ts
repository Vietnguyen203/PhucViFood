import { Inject, Injectable } from '@nestjs/common';
import { AppException } from '@phucvi/shared-library/api';
import { VoucherDiscountTypeCodec } from '@phucvi/shared-library/contracts';
import { PrismaCrudService } from '@phucvi/shared-library/crud';
import { toSafeNumber } from '@phucvi/shared-library/utils';
import type { Voucher } from '../../generated/client';
import { PrismaService } from '../prisma/prisma.service';
import type { CheckVoucherDto, CreateVoucherDto, UpdateVoucherDto } from './dto';
import { evaluateVoucher, type VoucherRule } from './voucher-rules';

export const VOUCHERS_SERVICE = Symbol('VOUCHERS_SERVICE');

export const toVoucherRule = (v: Voucher): VoucherRule => ({
  discountType: VoucherDiscountTypeCodec.toName(v.discountType),
  discountValue: v.discountValue, maxDiscount: v.maxDiscount, minSubtotal: v.minSubtotal,
  usageLimit: v.usageLimit, usedCount: v.usedCount, startsAt: v.startsAt, endsAt: v.endsAt, isActive: v.isActive,
});

export const toVoucherView = (v: Voucher) => ({
  id: v.id, code: v.code, description: v.description, discountType: VoucherDiscountTypeCodec.toName(v.discountType),
  discountValue: toSafeNumber(v.discountValue), maxDiscount: v.maxDiscount === null ? null : toSafeNumber(v.maxDiscount),
  minSubtotal: toSafeNumber(v.minSubtotal), usageLimit: v.usageLimit, usedCount: v.usedCount,
  startsAt: v.startsAt, endsAt: v.endsAt, isActive: v.isActive, createdAt: v.createdAt,
});

const isUnique = (e: unknown) => (e as { code?: string }).code === 'P2002';
const toDate = (s: string | null | undefined) => (s === undefined ? undefined : s === null ? null : new Date(s));
const big = (n: number | null | undefined) => (n === undefined ? undefined : n === null ? null : BigInt(n));

/** Kiểm tra chéo các trường: % không quá 100, giờ kết thúc sau giờ bắt đầu. */
function assertConsistent(type: 'PERCENT' | 'FIXED', value: number, startsAt: Date | null, endsAt: Date | null): void {
  if (type === 'PERCENT' && value > 100) throw AppException.validation([{ field: 'discountValue', messages: ['giảm theo % tối đa 100'] }]);
  if (startsAt && endsAt && endsAt <= startsAt) throw AppException.validation([{ field: 'endsAt', messages: ['thời điểm kết thúc phải sau thời điểm bắt đầu'] }]);
}

/** Admin quản lý mã giảm giá; khách kiểm tra mã ở bước thanh toán. Xóa là xóa hẳn (đơn cũ vẫn giữ mã và số tiền đã giảm). */
@Injectable()
export class VouchersService extends PrismaCrudService<Voucher, CreateVoucherDto, UpdateVoucherDto> {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {
    super(prisma.voucher, {
      label: 'mã giảm giá',
      sortableFields: ['createdAt', 'code', 'usedCount', 'endsAt'],
      defaultSort: '-createdAt',
      filterableFields: { isActive: 'boolean' },
      searchableFields: ['code', 'description'],
    });
  }

  protected override toResponse(v: Voucher) {
    return toVoucherView(v);
  }

  override async create(dto: CreateVoucherDto) {
    const startsAt = toDate(dto.startsAt) ?? null;
    const endsAt = toDate(dto.endsAt) ?? null;
    assertConsistent(dto.discountType, dto.discountValue, startsAt, endsAt);
    try {
      return toVoucherView(await this.prisma.voucher.create({
        data: {
          code: dto.code, description: dto.description || null, discountType: VoucherDiscountTypeCodec.toCode(dto.discountType),
          discountValue: BigInt(dto.discountValue), maxDiscount: big(dto.maxDiscount) ?? null, minSubtotal: BigInt(dto.minSubtotal ?? 0),
          usageLimit: dto.usageLimit ?? null, startsAt, endsAt, isActive: dto.isActive ?? true,
        },
      }));
    } catch (e) {
      if (isUnique(e)) throw AppException.conflict('Mã giảm giá đã tồn tại');
      throw e;
    }
  }

  override async update(id: string, dto: UpdateVoucherDto) {
    const cur = await this.findOrThrow(id);
    const startsAt = dto.startsAt === undefined ? cur.startsAt : toDate(dto.startsAt) ?? null;
    const endsAt = dto.endsAt === undefined ? cur.endsAt : toDate(dto.endsAt) ?? null;
    const type = dto.discountType ?? VoucherDiscountTypeCodec.toName(cur.discountType);
    assertConsistent(type, dto.discountValue ?? toSafeNumber(cur.discountValue), startsAt, endsAt);
    return toVoucherView(await this.prisma.voucher.update({
      where: { id },
      data: {
        description: dto.description === undefined ? undefined : dto.description || null,
        discountType: dto.discountType === undefined ? undefined : VoucherDiscountTypeCodec.toCode(dto.discountType),
        discountValue: big(dto.discountValue) ?? undefined, maxDiscount: big(dto.maxDiscount), minSubtotal: big(dto.minSubtotal) ?? undefined,
        usageLimit: dto.usageLimit, startsAt: toDate(dto.startsAt), endsAt: toDate(dto.endsAt), isActive: dto.isActive,
      },
    }));
  }

  /** Khách xem trước: mã dùng được không và giảm bao nhiêu cho giá trị sản phẩm này. Mã sai và mã không dùng được trả cùng lỗi 422 kèm lý do. */
  async check(dto: CheckVoucherDto) {
    const v = await this.prisma.voucher.findUnique({ where: { code: dto.code } });
    if (!v) throw AppException.businessRule('Mã giảm giá không đúng');
    const r = evaluateVoucher(toVoucherRule(v), BigInt(dto.subtotal), new Date());
    if (!r.ok) throw AppException.businessRule(r.message);
    return { code: v.code, description: v.description, discountAmount: toSafeNumber(r.discount) };
  }
}
