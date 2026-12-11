import { Inject, Injectable } from '@nestjs/common';
import { EventTypes, type AdjustmentCreatedPayload, type PayoutPaidPayload } from '@phucvi/shared-library/contracts';
import { OutboxService } from '@phucvi/shared-library/messaging';
import type { Prisma } from '../../generated/client';

/**
 * Phát sự kiện về tiền của CTV vào outbox, trong transaction đang mở: đã chi trả, phát sinh khoản trừ.
 * User service (nơi có email) nghe và gửi thư báo cho CTV.
 */
@Injectable()
export class MoneyNotifier {
  constructor(@Inject(OutboxService) private readonly outbox: OutboxService) {}

  payoutPaid(tx: Prisma.TransactionClient, payload: PayoutPaidPayload) {
    return this.outbox.add('commission', tx, {
      type: EventTypes.PAYOUT_PAID, aggregateType: payload.kind === 'PAYOUT' ? 'Payout' : 'TeamPeriod', aggregateId: payload.referenceId, payload,
    });
  }

  adjustmentCreated(tx: Prisma.TransactionClient, payload: AdjustmentCreatedPayload) {
    return this.outbox.add('commission', tx, {
      type: EventTypes.ADJUSTMENT_CREATED, aggregateType: 'Adjustment', aggregateId: payload.adjustmentId, payload,
    });
  }
}
