// Cổng gọi giữa các module trong cùng app (modular monolith), thay cho API HTTP nội bộ /internal/* trước đây.
// Module cung cấp đăng ký implementation cho token; module dùng inject token + interface, không import class của
// module khác (tránh import vòng giữa các package). `callPort` giữ nguyên ngữ nghĩa cũ của lời gọi HTTP:
// kết quả qua JSON (bigint thành number, Date thành chuỗi ISO), lỗi thành DownstreamError có mã HTTP như trước,
// nên các nơi đang xử lý DownstreamError (503, bỏ lượt, 404 thành null...) không phải đổi.
import { HttpException, type Type } from '@nestjs/common';
import { AppException } from '../api/errors';
import { jsonSafe } from '../api/json-safe';
import { createValidationPipe } from '../api/setup';
import { DownstreamError } from '../http/downstream';

/** Catalog: giữ hàng và trả hàng cho đơn. */
export const STOCK_PORT = Symbol('STOCK_PORT');
export interface StockPort {
  reserve(body: { orderId: string; items: Array<{ productId: string; variantId?: string; quantity: number }> }): Promise<unknown>;
  release(body: { orderId: string }): Promise<unknown>;
}

/** Affiliate: ghi nhận CTV cho đơn, tra CTV theo tài khoản, kiểm tra mã giới thiệu cho tracking. */
export const AFFILIATE_PORT = Symbol('AFFILIATE_PORT');
export interface AffiliatePort {
  resolveAttribution(body: unknown): Promise<unknown>;
  /** Ném lỗi 404 khi tài khoản chưa có hồ sơ CTV (như API cũ). */
  byUser(userId: string): Promise<unknown>;
  referralContext(body: { code: string; channel?: string }): Promise<unknown>;
}

/** Customer: tìm hoặc tạo khách theo SĐT, lấy thông tin liên hệ. */
export const CUSTOMER_PORT = Symbol('CUSTOMER_PORT');
export interface CustomerPort {
  upsert(body: unknown): Promise<unknown>;
  contact(customerId: string): Promise<unknown>;
}

/** Ordering: mã đơn có thật, thống kê đơn theo khách, đơn gần đây của khách, doanh thu kỳ của team. */
export const ORDERS_PORT = Symbol('ORDERS_PORT');
export interface OrdersPort {
  existence(body: { orderIds: string[] }): Promise<unknown>;
  customerOrderStats(body: { customerIds: string[] }): Promise<unknown>;
  recentOrders(customerId: string, limit: number): Promise<unknown>;
  teamRevenue(body: { periods: Array<{ key: string; affiliateId: string; from: string; to: string }> }): Promise<unknown>;
}

/** Kiểm tra và chuyển dữ liệu vào theo DTO như @ValidBody của API cũ (bỏ trường lạ thì báo lỗi, chuyển kiểu). */
export async function validated<T>(dto: Type<T>, value: unknown): Promise<T> {
  return (await createValidationPipe({ expectedType: dto }).transform(value, { type: 'body', metatype: dto })) as T;
}

/** Kết quả như sau khi qua JSON của API cũ. */
export function toWire<T>(value: unknown): T {
  return (value === undefined ? undefined : JSON.parse(JSON.stringify(jsonSafe(value)))) as T;
}

/** Gọi một cổng với ngữ nghĩa của lời gọi HTTP nội bộ cũ (xem đầu tệp). */
export async function callPort<T>(service: string, fn: () => Promise<unknown>): Promise<T> {
  try {
    return toWire<T>(await fn());
  } catch (e) {
    if (e instanceof DownstreamError) throw e;
    if (e instanceof AppException) throw new DownstreamError(service, e.status, e.code, e.message, e.details);
    if (e instanceof HttpException) throw new DownstreamError(service, e.getStatus(), null, e.message);
    // Lỗi khác (vd database) trước đây là 500 từ service kia: nơi gọi coi như service đó đang lỗi.
    throw new DownstreamError(service, 500, 'INTERNAL_ERROR', e instanceof Error ? e.message : String(e));
  }
}
