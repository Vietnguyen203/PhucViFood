import { Inject, Injectable, Logger } from '@nestjs/common';
import { MAILER, sendSafely, type Mailer } from '@phucvi/shared-library/mail';
import { CustomerClient } from '../clients/clients';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { CustomerOrderHub } from './customer-order-hub';
import { buildOrderStatusMail, type OrderMailEvent } from './order-status-email';

interface NotifyOrder { code: string; customerId: string; userId: string | null; totalAmount: number | bigint; shipName: string; shipEmail: string | null }

/**
 * Báo chuông của khách (nếu đơn gắn tài khoản và khách đang mở web) và gửi thư báo khi đơn đổi trạng thái hoặc đã nhận tiền. Email là email khách nhập lúc đặt chính đơn này; đơn cũ (chưa lưu email) mới hỏi service customer.
 * Chạy nền và nuốt mọi lỗi: thư hỏng hay customer sập không được làm hỏng việc chính.
 */
@Injectable()
export class OrderNotifier {
  private readonly logger = new Logger('OrderMail');

  constructor(
    @Inject(MAILER) private readonly mailer: Mailer,
    @Inject(CustomerClient) private readonly customers: CustomerClient,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CustomerOrderHub) private readonly hub: CustomerOrderHub,
  ) {}

  notify(order: NotifyOrder, event: OrderMailEvent): void {
    this.changed(order);
    void this.send(order, event).catch((e) => this.warn(order.code, e));
  }

  /** Chỉ báo chuông tải lại, không gửi thư (vd khách tự hủy, admin ghi hoàn tiền). Gọi sau khi đã lưu. */
  changed(order: Pick<NotifyOrder, 'userId'>): void {
    this.hub.ping(order.userId);
  }

  private async send(order: NotifyOrder, event: OrderMailEvent): Promise<void> {
    // Không lấy email của hồ sơ khách cho đơn mới: ai đặt đơn bằng cùng SĐT cũng đổi được email đó.
    const email = order.shipEmail ?? (await this.customers.contact(order.customerId)).email;
    if (!email) return;
    const message = buildOrderStatusMail(order, event, email, this.config.mail.publicBaseUrl);
    if (message) await sendSafely(this.mailer, message, (e) => this.warn(order.code, e));
  }

  private warn(code: string, e: unknown) {
    this.logger.error(`Không gửi được thư báo đơn ${code}: ${e instanceof Error ? e.message : e}`);
  }
}
