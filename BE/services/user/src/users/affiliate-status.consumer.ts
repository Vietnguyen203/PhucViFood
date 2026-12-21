import { Inject, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import {
  EventTypes, UserRoleCode, UserRoleCodec, type AdjustmentCreatedPayload, type AffiliateStatusChangedPayload, type EventEnvelope, type PayoutPaidPayload,
} from '@phucvi/shared-library/contracts';
import { MAILER, sendSafely, type Mailer, type MailMessage } from '@phucvi/shared-library/mail';
import { InboxService, RABBITMQ_CLIENT, RabbitMqClient } from '@phucvi/shared-library/messaging';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { PrismaService } from '../prisma/prisma.service';
import { buildAdjustmentMail, buildPayoutPaidMail, shouldMailPayout } from './affiliate-money-mail';
import { actionFor, buildApprovedMail, buildRejectedMail } from './affiliate-status';

const CONSUMER = 'user-affiliate-status';

/**
 * Nghe sự kiện đổi trạng thái hồ sơ CTV (service affiliate). Người đăng ký CTV dùng tài khoản khách trong lúc chờ duyệt;
 * được duyệt thì tài khoản thành CTV và nhận thư báo, bị từ chối thì nhận thư báo. Xử lý một lần cho mỗi sự kiện (inbox).
 * Cũng nghe sự kiện tiền của CTV (đã chi trả, phát sinh khoản trừ) để gửi thư báo: service này giữ email của tài khoản.
 */
@Injectable()
export class AffiliateStatusConsumer implements OnApplicationBootstrap {
  private readonly logger = new Logger('AffiliateStatus');

  constructor(
    @Inject(RABBITMQ_CLIENT) private readonly rabbit: RabbitMqClient,
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(InboxService) private readonly inbox: InboxService,
    @Inject(MAILER) private readonly mailer: Mailer,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.rabbit.subscribe({
      queue: this.config.eventQueue,
      routingKeys: [EventTypes.AFFILIATE_STATUS_CHANGED, EventTypes.PAYOUT_PAID, EventTypes.ADJUSTMENT_CREATED],
      prefetch: 1,
      handler: (event) => (event.type === EventTypes.AFFILIATE_STATUS_CHANGED
        ? this.handle(event.id, event.payload as AffiliateStatusChangedPayload)
        : this.handleMoney(event)),
    });
  }

  /** Đã chi trả / phát sinh khoản trừ: gửi thư cho CTV (một lần cho mỗi sự kiện). */
  async handleMoney(event: EventEnvelope): Promise<void> {
    const base = this.config.mail.publicBaseUrl;
    let message: MailMessage | null = null;
    await this.prisma.$transaction((tx) =>
      this.inbox.processOnce('user', tx, event.id, CONSUMER, async () => {
        const p = event.payload as PayoutPaidPayload | AdjustmentCreatedPayload;
        const user = await tx.user.findUnique({ where: { id: p.userId }, select: { email: true } });
        if (!user) { this.logger.warn(`Tài khoản ${p.userId} của CTV ${p.affiliateId} không tồn tại; không gửi thư`); return; }
        if (event.type === EventTypes.PAYOUT_PAID) {
          const payout = event.payload as PayoutPaidPayload;
          if (shouldMailPayout(payout)) message = buildPayoutPaidMail(user.email, payout, base);
        } else if (event.type === EventTypes.ADJUSTMENT_CREATED) {
          message = buildAdjustmentMail(user.email, event.payload as AdjustmentCreatedPayload, base);
        }
      }),
    );
    // Gửi sau khi đã ghi inbox (sự kiện gửi lặp không gửi thư hai lần). Lỗi thư chỉ ghi log.
    const m = message as MailMessage | null;
    if (m) void sendSafely(this.mailer, m, (e) => this.logger.error(`Không gửi được thư cho CTV (${event.type}): ${e instanceof Error ? e.message : e}`));
  }

  async handle(eventId: string, p: AffiliateStatusChangedPayload): Promise<void> {
    let mail: { to: string; kind: 'APPROVED' | 'REJECTED' } | null = null;
    await this.prisma.$transaction((tx) =>
      this.inbox.processOnce('user', tx, eventId, CONSUMER, async () => {
        const user = await tx.user.findUnique({ where: { id: p.userId } });
        if (!user) { this.logger.warn(`Hồ sơ CTV ${p.affiliateId} gắn tài khoản ${p.userId} không tồn tại; bỏ qua`); return; }
        const action = actionFor(p.fromStatus, p.toStatus, UserRoleCodec.toName(user.role));
        if (action.promote) {
          await tx.user.update({ where: { id: user.id }, data: { role: UserRoleCode.AFFILIATE } });
          // Token đang dùng còn ghi vai trò khách: đăng xuất để lần đăng nhập sau nhận đúng vai trò CTV.
          await tx.refreshToken.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
        }
        if (action.mail) mail = { to: user.email, kind: action.mail };
      }),
    );
    // Gửi sau khi đã ghi xong (gửi lặp lại chỉ khi sự kiện chưa từng được xử lý). Lỗi thư chỉ ghi log.
    const m = mail as { to: string; kind: 'APPROVED' | 'REJECTED' } | null;
    if (m) {
      const message = m.kind === 'APPROVED' ? buildApprovedMail(m.to, this.config.mail.publicBaseUrl) : buildRejectedMail(m.to, this.config.mail.publicBaseUrl);
      void sendSafely(this.mailer, message, (e) => this.logger.error(`Không gửi được thư kết quả duyệt CTV: ${e instanceof Error ? e.message : e}`));
    }
  }
}
