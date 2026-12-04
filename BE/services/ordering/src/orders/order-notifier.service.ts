import { Inject, Injectable, Logger } from '@nestjs/common';
import { MAILER, sendSafely, type Mailer } from '@phucvi/shared-library/mail';
import { CustomerClient } from '../clients/clients';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { buildOrderStatusMail, type OrderMailEvent } from './order-status-email';

interface NotifyOrder { code: string; customerId: string; totalAmount: number | bigint; shipName: string }

/**
 * Gửi thư báo khách khi đơn đổi trạng thái hoặc đã nhận tiền. Email lấy từ service customer (email khách nhập lúc đặt hàng).
 * Chạy nền và nuốt mọi lỗi: thư hỏng hay customer sập không được làm hỏng việc chính.
 */
@Injectable()
export class OrderNotifier {
  private readonly logger = new Logger('OrderMail');

  constructor(
    @Inject(MAILER) private readonly mailer: Mailer,
    @Inject(CustomerClient) private readonly customers: CustomerClient,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  notify(order: NotifyOrder, event: OrderMailEvent): void {
    void this.send(order, event).catch((e) => this.warn(order.code, e));
  }

  private async send(order: NotifyOrder, event: OrderMailEvent): Promise<void> {
    const { email } = await this.customers.contact(order.customerId);
    if (!email) return;
    const message = buildOrderStatusMail(order, event, email, this.config.mail.publicBaseUrl);
    if (message) await sendSafely(this.mailer, message, (e) => this.warn(order.code, e));
  }

  private warn(code: string, e: unknown) {
    this.logger.warn(`Không gửi được thư báo đơn ${code}: ${e instanceof Error ? e.message : e}`);
  }
}
