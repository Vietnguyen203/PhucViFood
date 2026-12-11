import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  CommissionStatusCodec, ConfirmSourceCodec, EventTypes, type EventEnvelope, type OrderPlacedPayload, type OrderStatusChangedPayload,
  type UserRoleChangedPayload,
} from '@phucvi/shared-library/contracts';
import { InboxService } from '@phucvi/shared-library/messaging';
import { calculateCommission, toSafeNumber, uuidv7 } from '@phucvi/shared-library/utils';
import type { Prisma } from '../../generated/client';
import { PrismaService } from '../prisma/prisma.service';
import { CommissionNotifier } from './commission-notifier';
import { MoneyNotifier } from './money-notifier';

const CONSUMER = 'commission-order-events';

/**
 * Tạo và cập nhật hoa hồng theo sự kiện đơn hàng:
 * - ordering.order.placed        -> ESTIMATED (chỉ khi đơn gắn CTV hợp lệ, không phải tự mua)
 * - status_changed COMPLETED     -> CONFIRMED (khách xác nhận nhận hàng, hoặc admin chuyển sau khi CSKH xử lý)
 * - status_changed CANCELLED/RETURNED -> CANCELLED (nếu hoa hồng đã PAID thì giữ PAID và tạo khoản trừ chờ, xem AdjustmentsService)
 * - user.user.role_changed       -> đánh dấu hồ sơ là Team Kinh Doanh (vai trò TEAM) hay không; team không có hoa hồng theo đơn
 * Xử lý idempotent: sự kiện gửi lặp không tạo trùng hay đổi trạng thái hai lần (inbox + order_id UNIQUE).
 */
@Injectable()
export class CommissionEventsService {
  private readonly logger = new Logger('CommissionEvents');

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(InboxService) private readonly inbox: InboxService,
    @Inject(CommissionNotifier) private readonly notifier: CommissionNotifier,
    @Inject(MoneyNotifier) private readonly money: MoneyNotifier,
  ) {}

  async handle(event: EventEnvelope): Promise<void> {
    if (event.type === EventTypes.ORDER_PLACED) {
      await this.once(event, (tx) => this.onOrderPlaced(tx, event.payload as OrderPlacedPayload));
    } else if (event.type === EventTypes.ORDER_STATUS_CHANGED) {
      await this.once(event, (tx) => this.onStatusChanged(tx, event.payload as OrderStatusChangedPayload));
    } else if (event.type === EventTypes.USER_ROLE_CHANGED) {
      const p = event.payload as UserRoleChangedPayload;
      // Hồ sơ có thể chưa có (team điền hồ sơ sau): lúc tạo hồ sơ sẽ lấy vai trò từ token.
      await this.once(event, async (tx) => { await tx.affiliate.updateMany({ where: { userId: p.userId }, data: { isTeam: p.toRole === 'TEAM' } }); });
    }
    // Các sự kiện khác không liên quan hoa hồng.
  }

  private once(event: EventEnvelope, fn: (tx: Prisma.TransactionClient) => Promise<void>) {
    return this.prisma.$transaction((tx) => this.inbox.processOnce('commission', tx, event.id, CONSUMER, () => fn(tx)));
  }

  private async onOrderPlaced(tx: Prisma.TransactionClient, p: OrderPlacedPayload): Promise<void> {
    if (!p.affiliateId || p.isSelfPurchase || p.commissionRateBps === null) return; // vãng lai hoặc tự mua: không hoa hồng

    const affiliate = await tx.affiliate.findUnique({ where: { id: p.affiliateId }, select: { id: true, isTeam: true } });
    if (!affiliate) {
      this.logger.warn(`Đơn ${p.code} gắn CTV ${p.affiliateId} không tồn tại; bỏ qua hoa hồng`);
      return;
    }
    if (affiliate.isTeam) return; // Team Kinh Doanh: hoa hồng tính theo kỳ (team_periods), không theo đơn

    const id = uuidv7();
    // Cơ sở là giá sản phẩm sau khi trừ mã giảm giá (không gồm ship): CTV không hưởng hoa hồng trên phần shop đã giảm cho khách.
    const base = Math.max(0, p.subtotalAmount - (p.discountAmount ?? 0));
    const amount = calculateCommission(base, p.commissionRateBps);
    const created = await tx.commission.createMany({
      data: [{
        id, orderId: p.orderId, orderCode: p.code, affiliateId: p.affiliateId, linkId: p.linkId, channelCode: p.channelCode,
        rateBps: p.commissionRateBps, baseAmount: BigInt(base), amount: BigInt(amount),
        status: CommissionStatusCodec.toCode('ESTIMATED'),
      }],
      skipDuplicates: true, // order_id UNIQUE: đơn đã có hoa hồng thì không tạo lại
    });
    if (created.count === 1) {
      await this.notifier.emit(tx, { id, orderId: p.orderId, affiliateId: p.affiliateId, amount: BigInt(amount) }, null, 'ESTIMATED');
    }
  }

  private async onStatusChanged(tx: Prisma.TransactionClient, p: OrderStatusChangedPayload): Promise<void> {
    const commission = await tx.commission.findUnique({ where: { orderId: p.orderId } });
    if (!commission) return; // đơn vãng lai hoặc tự mua
    const from = CommissionStatusCodec.toName(commission.status);
    const at = new Date(p.at);

    if (p.toStatus === 'COMPLETED' && from === 'ESTIMATED') {
      await this.move(tx, commission, from, 'CONFIRMED', {
        confirmedAt: at, confirmedBy: ConfirmSourceCodec.toCode(p.receivedBy ?? 'CUSTOMER'),
      });
    } else if (p.toStatus === 'CANCELLED' || p.toStatus === 'RETURNED') {
      if (from === 'ESTIMATED' || from === 'CONFIRMED') {
        await this.move(tx, commission, from, 'CANCELLED', {
          cancelledAt: at, cancelReason: p.toStatus === 'CANCELLED' ? 'Đơn bị hủy' : 'Đơn bị hoàn',
        });
      } else if (from === 'PAID') {
        // Đã chi trả rồi mới hoàn: giữ nguyên PAID (tiền đã chuyển, lịch sử phải đúng) và ghi một khoản trừ chờ,
        // tự trừ vào đợt chi kế tiếp. UNIQUE commission_id nên sự kiện gửi lặp không tạo hai khoản trừ.
        const adjustmentId = uuidv7();
        const reason = p.toStatus === 'RETURNED' ? 'Đơn bị hoàn sau khi đã chi trả hoa hồng' : 'Đơn bị hủy sau khi đã chi trả hoa hồng';
        const created = await tx.adjustment.createMany({
          data: [{
            id: adjustmentId, commissionId: commission.id, orderId: commission.orderId, orderCode: commission.orderCode,
            affiliateId: commission.affiliateId, amount: commission.amount, reason,
          }],
          skipDuplicates: true,
        });
        if (created.count === 1) {
          this.logger.warn(`Đơn ${p.code} bị ${p.toStatus} sau khi hoa hồng ${commission.id} đã PAID: tạo khoản trừ ${commission.amount} chờ trừ vào đợt chi sau`);
          // Thư báo cho CTV (user service gửi sau khi transaction ghi xong).
          const affiliate = await tx.affiliate.findUnique({ where: { id: commission.affiliateId }, select: { userId: true } });
          if (affiliate) {
            await this.money.adjustmentCreated(tx, {
              adjustmentId, affiliateId: commission.affiliateId, userId: affiliate.userId, orderCode: commission.orderCode,
              amount: toSafeNumber(commission.amount), reason,
            });
          }
        }
      }
    }
  }

  private async move(
    tx: Prisma.TransactionClient,
    c: { id: string; orderId: string; affiliateId: string; amount: bigint; status: number },
    from: 'ESTIMATED' | 'CONFIRMED',
    to: 'CONFIRMED' | 'CANCELLED',
    data: Prisma.CommissionUpdateManyMutationInput,
  ): Promise<void> {
    const claimed = await tx.commission.updateMany({ where: { id: c.id, status: c.status }, data: { ...data, status: CommissionStatusCodec.toCode(to) } });
    if (claimed.count === 1) await this.notifier.emit(tx, c, from, to);
  }
}
