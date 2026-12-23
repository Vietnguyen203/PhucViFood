// Catalog, affiliate, customer giả cho test của ordering, dưới dạng cổng trong tiến trình (như app thật gọi nhau).
// Lỗi nghiệp vụ ném AppException, module "sập" ném Error: `callPort` của client ordering đổi thành DownstreamError như thật.
import { randomUUID } from 'node:crypto';
import { AppException, ErrorCode } from '@phucvi/shared-library/api';
import type { AffiliatePort, CustomerPort, StockPort } from '@phucvi/shared-library/ports';

export interface FakeProduct { id: string; name: string; sku: string; unit: string; price: number; stock: number; available?: boolean }
export interface FakeAffiliate { id: string; code: string; rate: number; phone: string; expired?: boolean; linkId?: string | null }
export type Mode = 'ok' | 'down';
type Item = { productId: string; variantId?: string; quantity: number };

export class FakeDownstream {
  mode: Record<'catalog' | 'affiliate' | 'customer', Mode> = { catalog: 'ok', affiliate: 'ok', customer: 'ok' };

  readonly products = new Map<string, FakeProduct>();
  readonly reservations = new Map<string, { items: Item[]; released: boolean }>();
  /** Tên tổ hợp lựa chọn theo variantId (như catalog trả, vd "Tím / 16mm"); không có thì tổ hợp không bán. */
  readonly variantNames = new Map<string, string>();
  readonly affiliates = new Map<string, FakeAffiliate>(); // theo mã giới thiệu
  readonly userToAffiliate = new Map<string, string>();
  readonly customers = new Map<string, string>(); // SĐT -> id
  readonly customerEmails = new Map<string, string | null>(); // id -> email nhập lúc đặt gần nhất

  calls = { reserve: 0, release: 0, resolve: 0, upsert: 0, lookup: 0 };
  lastResolve: Record<string, any> | null = null;
  lastUpsert: Record<string, any> | null = null;

  addProduct(p: Partial<FakeProduct> & { price: number; stock: number }): FakeProduct {
    const id = randomUUID();
    const product: FakeProduct = { id, name: `IT Sản phẩm ${id.slice(0, 6)}`, sku: `SKU-${id.slice(0, 6)}`, unit: 'hộp 500g', available: true, ...p };
    this.products.set(product.id, product);
    return product;
  }

  addAffiliate(a: Partial<FakeAffiliate> & { code: string }): FakeAffiliate {
    const aff: FakeAffiliate = { id: randomUUID(), rate: 1000, phone: `+849${Math.floor(10000000 + Math.random() * 89999999)}`, linkId: null, ...a };
    this.affiliates.set(aff.code, aff);
    return aff;
  }

  stockOf(productId: string): number { return this.products.get(productId)!.stock; }

  reset(): void {
    this.mode = { catalog: 'ok', affiliate: 'ok', customer: 'ok' };
    this.calls = { reserve: 0, release: 0, resolve: 0, upsert: 0, lookup: 0 };
    this.lastResolve = null;
    this.lastUpsert = null;
  }

  /** Module đang "sập" thì ném lỗi hệ thống (callPort đổi thành DownstreamError 500). */
  private up(service: keyof FakeDownstream['mode']): void {
    if (this.mode[service] === 'down') throw new Error(`${service} lỗi hệ thống`);
  }

  readonly stock: StockPort = {
    reserve: async (input) => {
      this.up('catalog');
      const body = structuredClone(input);
      this.calls.reserve++;
      const existing = this.reservations.get(body.orderId);
      if (existing) return this.snapshot(body.orderId, existing.items, true); // idempotent theo đơn
      const unavailable = body.items.filter((i) => !this.products.get(i.productId)?.available);
      if (unavailable.length) {
        throw new AppException(ErrorCode.BUSINESS_RULE_VIOLATION, 'Có sản phẩm không còn được bán', unavailable.map((i) => ({ productId: i.productId, reason: 'NOT_AVAILABLE' })));
      }
      const insufficient = body.items.filter((i) => this.products.get(i.productId)!.stock < i.quantity);
      if (insufficient.length) {
        throw AppException.conflict('Không đủ tồn kho', insufficient.map((i) => ({ productId: i.productId, requested: i.quantity, available: this.products.get(i.productId)!.stock })));
      }
      for (const i of body.items) this.products.get(i.productId)!.stock -= i.quantity;
      this.reservations.set(body.orderId, { items: body.items, released: false });
      return this.snapshot(body.orderId, body.items, false);
    },
    release: async ({ orderId }) => {
      this.up('catalog');
      this.calls.release++;
      const r = this.reservations.get(orderId);
      if (!r) return { released: false, reason: 'NO_RESERVATION' };
      if (r.released) return { released: true, alreadyReleased: true };
      for (const i of r.items) this.products.get(i.productId)!.stock += i.quantity;
      r.released = true;
      return { released: true, alreadyReleased: false };
    },
  };

  readonly affiliate: AffiliatePort = {
    resolveAttribution: async (input) => {
      this.up('affiliate');
      const body = structuredClone(input) as { referralCode?: string; cookie?: { code: string; channelCode?: string | null }; customerPhone: string };
      this.calls.resolve++;
      this.lastResolve = body;
      const typed = body.referralCode?.toLowerCase();
      const code = typed ?? body.cookie?.code?.toLowerCase() ?? null;
      const source = typed ? 'CODE' : 'LINK';
      const channelCode = body.cookie?.channelCode ?? null;
      const aff = code ? this.affiliates.get(code) : undefined;
      const guest = (reason: string) => ({
        affiliateId: null, linkId: null, channelCode: null, referralCodeUsed: code, attributionSource: null,
        isSelfPurchase: false, commissionEligible: false, commissionRateBps: null, reason,
      });
      if (!aff) return guest('NO_AFFILIATE');
      if (aff.expired) return guest('OUT_OF_CONTRACT');
      const self = aff.phone === body.customerPhone;
      return {
        affiliateId: aff.id, linkId: aff.linkId ?? null, channelCode, referralCodeUsed: code, attributionSource: source,
        isSelfPurchase: self, commissionEligible: !self, commissionRateBps: self ? null : aff.rate, reason: self ? 'SELF_PURCHASE' : 'OK',
      };
    },
    byUser: async (userId) => {
      this.up('affiliate');
      this.calls.lookup++;
      const id = this.userToAffiliate.get(userId);
      if (!id) throw AppException.notFound('Tài khoản này chưa có hồ sơ cộng tác viên');
      return { affiliateId: id, referralCode: 'x', status: 'ACTIVE' };
    },
    referralContext: async () => { throw new Error('test ordering không dùng'); },
  };

  readonly customer: CustomerPort = {
    upsert: async (input) => {
      this.up('customer');
      const body = structuredClone(input) as { phone: string; email?: string };
      this.calls.upsert++;
      this.lastUpsert = body;
      const isNew = !this.customers.has(body.phone);
      if (isNew) this.customers.set(body.phone, randomUUID());
      const id = this.customers.get(body.phone)!;
      if (body.email || isNew) this.customerEmails.set(id, body.email ?? null);
      return { id, phone: body.phone, isNew };
    },
    contact: async (id) => {
      this.up('customer');
      if (!this.customerEmails.has(id)) throw AppException.notFound('Khách hàng không tồn tại');
      return { email: this.customerEmails.get(id), fullName: 'Khách' };
    },
  };

  private snapshot(orderId: string, items: Item[], replayed: boolean) {
    const rows = items.map((i) => {
      const p = this.products.get(i.productId)!;
      return {
        productId: i.productId, variantId: i.variantId ?? null, variantName: i.variantId ? this.variantNames.get(i.variantId) ?? null : null,
        name: p.name, sku: p.sku, unit: p.unit, unitPrice: p.price, quantity: i.quantity, lineTotal: p.price * i.quantity,
      };
    });
    return { orderId, replayed, items: rows, subtotal: rows.reduce((s, r) => s + r.lineTotal, 0) };
  }
}
