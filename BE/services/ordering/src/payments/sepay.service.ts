import { Inject, Injectable, Logger } from '@nestjs/common';
import { AppException, PageResult, parsePageParams } from '@phucvi/shared-library/api';
import {
  ActorTypeCodec, BankTransactionResultCodec, OrderStatusCodec, PaymentMethodCodec, PaymentStatusCodec, type BankTransactionResultCode,
} from '@phucvi/shared-library/contracts';
import type { BankTransaction } from '@phucvi/database';
import { APP_CONFIG, type AppConfig } from '../config/app-config';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { OrderNotifier } from '../orders/order-notifier.service';
import { decide, extractOrderCode, isValidApiKey, parseSepayPayload, parseVnTime, type MatchResult, type SepayPayload } from './sepay';

const digits = (s: string) => s.replace(/\D/g, '');

const toView = (t: BankTransaction) => ({
  id: t.id,
  sepayId: Number(t.sepayId),
  gateway: t.gateway,
  accountNumber: t.accountNumber,
  transferType: t.transferType,
  amount: Number(t.amount),
  content: t.content,
  referenceCode: t.referenceCode,
  transactionAt: t.transactionAt,
  orderCode: t.orderCode,
  orderId: t.orderId,
  result: BankTransactionResultCodec.toName(t.result as BankTransactionResultCode),
  note: t.note,
  createdAt: t.createdAt,
});

/**
 * Xác nhận chuyển khoản tự động qua SePay: SePay báo có tiền vào, service này tìm đơn theo mã trong nội dung, kiểm tra số tiền
 * rồi ghi nhận đã thanh toán (giống admin bấm "Đã thanh toán"). Mọi giao dịch đều được lưu để admin đối soát.
 */
@Injectable()
export class SepayService {
  private readonly logger = new Logger('SePay');

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SettingsService) private readonly settings: SettingsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(OrderNotifier) private readonly notifier: OrderNotifier,
  ) {}

  get enabled(): boolean {
    return this.config.sepayWebhookKey !== null;
  }

  /** Webhook: kiểm tra khóa, đọc dữ liệu, đối chiếu và lưu. Gọi lại cùng giao dịch (SePay gửi lại) thì không làm gì thêm. */
  async handleWebhook(authorization: string | undefined, body: unknown): Promise<{ result: MatchResult | 'DUPLICATE'; orderCode: string | null }> {
    if (!this.config.sepayWebhookKey) throw AppException.notFound('Chưa bật xác nhận chuyển khoản tự động');
    if (!isValidApiKey(authorization, this.config.sepayWebhookKey)) throw AppException.unauthorized('Khóa API không hợp lệ');
    const p = parseSepayPayload(body);
    if (!p) throw AppException.validation([{ field: 'body', messages: ['Dữ liệu SePay không đúng định dạng'] }]);
    return this.process(p);
  }

  private async decideFor(p: SepayPayload): Promise<{ result: MatchResult; note: string; orderCode: string | null; order: { id: string; status: number; paymentStatus: number; code: string; customerId: string; userId: string | null; totalAmount: bigint; shipName: string; shipEmail: string | null } | null }> {
    if (p.transferType !== 'in') return { result: 'IGNORED', note: 'Tiền ra', orderCode: null, order: null };
    const bank = await this.settings.bankAccount();
    if (bank && p.accountNumber && digits(bank.accountNo) !== digits(p.accountNumber)) {
      return { result: 'IGNORED', note: `Tiền vào tài khoản khác (${p.accountNumber}), không phải tài khoản nhận tiền của cửa hàng`, orderCode: null, order: null };
    }
    const orderCode = extractOrderCode(p.content);
    if (!orderCode) return { result: 'NO_ORDER', note: 'Không thấy mã đơn trong nội dung chuyển khoản', orderCode: null, order: null };
    const order = await this.prisma.order.findUnique({ where: { code: orderCode } });
    if (!order) return { result: 'NO_ORDER', note: `Không có đơn ${orderCode}`, orderCode, order: null };
    const d = decide({
      paymentMethod: PaymentMethodCodec.toName(order.paymentMethod),
      paymentStatus: PaymentStatusCodec.toName(order.paymentStatus),
      status: OrderStatusCodec.toName(order.status),
      totalAmount: order.totalAmount,
    }, p.transferAmount);
    return { ...d, orderCode, order };
  }

  private async process(p: SepayPayload): Promise<{ result: MatchResult | 'DUPLICATE'; orderCode: string | null }> {
    // Đã nhận giao dịch này rồi (SePay gửi lại): trả thành công, không ghi gì.
    if (await this.prisma.bankTransaction.findUnique({ where: { sepayId: BigInt(p.id) }, select: { id: true } })) return { result: 'DUPLICATE', orderCode: null };

    const d = await this.decideFor(p);
    const ref = p.referenceCode ? `, mã ngân hàng ${p.referenceCode}` : '';
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        let result = d.result;
        let note = d.note;
        if (result === 'MATCHED' && d.order) {
          // Nguyên tử: chỉ ghi nhận nếu đơn vẫn chờ thanh toán (admin hoặc giao dịch khác có thể vừa ghi nhận).
          const claimed = await tx.order.updateMany({
            where: { id: d.order.id, paymentStatus: PaymentStatusCodec.toCode('UNPAID') },
            data: { paymentStatus: PaymentStatusCodec.toCode('PAID') },
          });
          if (claimed.count === 0) {
            result = 'NOT_PAYABLE';
            note = 'Đơn vừa được ghi nhận thanh toán ở nơi khác (có thể khách chuyển hai lần)';
          } else {
            await tx.orderStatusHistory.create({
              data: {
                orderId: d.order.id, fromStatus: d.order.status, toStatus: d.order.status, actorType: ActorTypeCodec.toCode('SYSTEM'),
                note: `Thanh toán: UNPAID -> PAID (chuyển khoản tự động qua SePay, ${p.transferAmount} đ${ref})${note ? `. ${note}` : ''}`,
              },
            });
          }
        }
        // sepay_id UNIQUE: hai lần gửi đến cùng lúc thì một lần lỗi trùng và cả transaction (kể cả ghi nhận đơn) quay lại.
        await tx.bankTransaction.create({
          data: {
            sepayId: BigInt(p.id), gateway: p.gateway, accountNumber: p.accountNumber, transferType: p.transferType,
            amount: BigInt(p.transferAmount), content: p.content, referenceCode: p.referenceCode,
            transactionAt: parseVnTime(p.transactionDate), orderCode: d.orderCode, orderId: d.order?.id ?? null,
            result: BankTransactionResultCodec.toCode(result), note: note || null,
          },
        });
        return result;
      });
      if (result === 'MATCHED') {
        this.logger.log(`Đơn ${d.orderCode} đã thanh toán (SePay ${p.id}, ${p.transferAmount} đ)`);
        if (d.order) this.notifier.notify(d.order, { kind: 'paid' });
      }
      else if (result !== 'IGNORED') this.logger.warn(`Giao dịch SePay ${p.id} cần admin xem: ${result}${d.orderCode ? ` ${d.orderCode}` : ''}`);
      return { result, orderCode: d.orderCode };
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') return { result: 'DUPLICATE', orderCode: null };
      throw e;
    }
  }

  /** Admin xem giao dịch (mặc định tất cả; ?result=NO_ORDER... để lọc những giao dịch cần xử lý). */
  async list(query: Record<string, unknown>) {
    const { page, pageSize, skip, take } = parsePageParams(query);
    const raw = typeof query.result === 'string' ? query.result : '';
    const names = raw.split(',').map((s) => s.trim()).filter(Boolean);
    for (const n of names) {
      if (!(BankTransactionResultCodec.names as readonly string[]).includes(n)) {
        throw AppException.validation([{ field: 'result', messages: [`giá trị phải thuộc: ${BankTransactionResultCodec.names.join(', ')}`] }]);
      }
    }
    const where = names.length ? { result: { in: names.map((n) => BankTransactionResultCodec.toCode(n as never)) } } : {};
    const [rows, total] = await Promise.all([
      this.prisma.bankTransaction.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip, take }),
      this.prisma.bankTransaction.count({ where }),
    ]);
    return new PageResult(rows.map(toView), total, page, pageSize);
  }
}
