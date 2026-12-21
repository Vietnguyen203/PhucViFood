import { Inject, Injectable } from '@nestjs/common';
import { AppException, ErrorCode } from '@phucvi/shared-library/api';
import type { AttributionSource } from '@phucvi/shared-library/contracts';
import { DownstreamError } from '@phucvi/shared-library/http';
import { AFFILIATE_PORT, callPort, CUSTOMER_PORT, STOCK_PORT, type AffiliatePort, type CustomerPort, type StockPort } from '@phucvi/shared-library/ports';

// ───────── Hợp đồng với service catalog ─────────
export interface ReservedItem {
  productId: string;
  /** Tổ hợp lựa chọn đã giữ và tên của nó (vd "Tím / 16mm"); null với sản phẩm không có lựa chọn. */
  variantId: string | null;
  variantName: string | null;
  name: string;
  sku: string | null;
  unit: string | null;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}
export interface Reservation { orderId: string; replayed: boolean; items: ReservedItem[]; subtotal: number }

// ───────── Hợp đồng với service affiliate ─────────
export interface AttributionRequest {
  referralCode?: string;
  cookie?: { code: string; channelCode?: string | null; clickedAt: string; maxAgeDays?: number };
  customerPhone: string;
  orderedAt: string;
}
export interface Attribution {
  affiliateId: string | null;
  linkId: string | null;
  channelCode: string | null;
  referralCodeUsed: string | null;
  attributionSource: AttributionSource | null;
  isSelfPurchase: boolean;
  commissionEligible: boolean;
  commissionRateBps: number | null;
  reason: string;
}

// ───────── Hợp đồng với service customer ─────────
export interface CustomerUpsertRequest {
  phone: string;
  fullName: string;
  email?: string;
  province?: string;
  ward?: string;
  addressLine?: string;
  /** Khách đồng ý nhận tư vấn ở bước thanh toán. Service customer ghi nhận thời điểm đồng ý. */
  marketingConsent?: boolean;
  /** Nguồn đầu tiên (chỉ dùng khi tạo khách mới). */
  firstAffiliateId?: string | null;
  firstChannelCode?: string | null;
}
export interface CustomerRef { id: string; phone: string; isNew: boolean }

/** Đổi lỗi gọi service khác thành lỗi trả cho client: lỗi hạ tầng là 503, lỗi nghiệp vụ giữ nguyên mã. */
export function toClientError(e: unknown, whenUnavailable: string): unknown {
  if (!(e instanceof DownstreamError)) return e;
  if (e.status === 409) return AppException.conflict(e.message, e.details);
  if (e.status === 422) return new AppException(ErrorCode.BUSINESS_RULE_VIOLATION, e.message, e.details);
  return AppException.unavailable(whenUnavailable);
}

/** Gọi catalog: giữ hàng và trả hàng (qua cổng trong app, xem shared-library/ports). */
@Injectable()
export class CatalogClient {
  constructor(@Inject(STOCK_PORT) private readonly port: StockPort) {}

  reserve(orderId: string, items: Array<{ productId: string; variantId?: string; quantity: number }>): Promise<Reservation> {
    // Idempotent theo orderId: gọi lại trả bản phát lại, không trừ kho lần hai.
    return callPort('catalog', () => this.port.reserve({ orderId, items }));
  }

  release(orderId: string): Promise<{ released: boolean }> {
    return callPort('catalog', () => this.port.release({ orderId }));
  }
}

/** Gọi affiliate: ghi nhận CTV cho đơn, tra CTV theo tài khoản. */
@Injectable()
export class AffiliateClient {
  constructor(@Inject(AFFILIATE_PORT) private readonly port: AffiliatePort) {}

  resolveAttribution(req: AttributionRequest): Promise<Attribution> {
    return callPort('affiliate', () => this.port.resolveAttribution(req));
  }

  /** Trả null nếu tài khoản chưa có hồ sơ CTV. */
  async lookupByUser(userId: string): Promise<{ affiliateId: string; referralCode: string; status: string } | null> {
    try {
      return await callPort('affiliate', () => this.port.byUser(userId));
    } catch (e) {
      if (e instanceof DownstreamError && e.status === 404) return null;
      throw e;
    }
  }
}

/** Gọi customer: tìm hoặc tạo khách theo SĐT. */
@Injectable()
export class CustomerClient {
  constructor(@Inject(CUSTOMER_PORT) private readonly port: CustomerPort) {}

  upsert(req: CustomerUpsertRequest): Promise<CustomerRef> {
    return callPort('customer', () => this.port.upsert(req));
  }

  /** Email (có thể null) và họ tên của khách, để gửi thư báo trạng thái đơn. */
  contact(id: string): Promise<{ email: string | null; fullName: string }> {
    return callPort('customer', () => this.port.contact(id));
  }
}
