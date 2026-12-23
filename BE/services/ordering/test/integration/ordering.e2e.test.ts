// Test tích hợp service ordering: Postgres (ordering_db) + RabbitMQ thật, gọi API qua HTTP thật.
// catalog, affiliate, customer được giả bằng máy chủ HTTP (xem fake-downstream.ts) để kiểm tra cả nhánh lỗi và bồi hoàn.
// Chạy: pnpm --filter @phucvi/ordering test:integration
import { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { setupApp } from '@phucvi/shared-library/api';
import { portRequest, withHttpPorts } from '@phucvi/shared-library/ports/testing';
import { generateJwtKeyPair, signAccessToken } from '@phucvi/shared-library/auth';
import { AttributionSourceCodec, OrderStatusCodec, PaymentStatusCodec, ReceivedByCodec } from '@phucvi/shared-library/contracts';
import { MAILER, type MemoryMailer } from '@phucvi/shared-library/mail';
import { uuidv7 } from '@phucvi/shared-library/utils';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module';
import { EXPIRED_PAYMENT_REASON, OrderExpiryService } from '../../src/orders/order-expiry.service';
import { OrdersService } from '../../src/orders/orders.service';
import { ORDER_CODE_REGEX } from '../../src/common/validators';
import { loadConfig, type AppConfig } from '../../src/config/app-config';
import { hmacSha512, signingString, verifySignature } from '../../src/payments/vnpay';
import { PrismaService } from '../../src/prisma/prisma.service';
import { SettingsService } from '../../src/settings/settings.service';
import { FakeDownstream, type FakeProduct } from './fake-downstream';

/** Cặp khóa riêng của file test: service chỉ nhận khóa công khai, test giữ khóa riêng để ký token thay cho user service. */
const KEYS = generateJwtKeyPair();
const SEPAY_KEY = 'it-sepay-webhook-key-1234567890';

const enabled = process.env.RUN_INTEGRATION === '1';
const DB_URL = process.env.DATABASE_URL ?? 'mysql://root:mariadb@127.0.0.1:3307/phucvi_test';
const RABBIT_URL = process.env.RABBITMQ_URL ?? 'amqp://phucvi:phucvi@127.0.0.1:5672';
const INTERNAL_KEY = 'integration-internal-key-1234567890';
const VNPAY_SECRET = 'integration-vnpay-secret-0123456789';
const rand = (n = 6) => Math.random().toString(36).slice(2, 2 + n).padEnd(n, '0');
const digits = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join('');

describe.skipIf(!enabled)('service ordering (HTTP + Postgres + RabbitMQ thật, service phụ thuộc được giả)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let config: AppConfig;
  let base: string;
  let transferBefore: { value: unknown } | null = null;
  const fake = new FakeDownstream(INTERNAL_KEY);

  // ───────── Hỗ trợ ─────────
  const token = (role: 'ADMIN' | 'AFFILIATE' | 'CUSTOMER', id = uuidv7()) => signAccessToken({ id, email: `${rand()}@example.com`, role }, { ...config.jwt, privateKey: KEYS.privateKey });
  const admin = () => token('ADMIN');

  async function api(method: string, path: string, opts: { token?: string; body?: unknown; headers?: Record<string, string> } = {}) {
    // API nội bộ /internal/* đã thành cổng gọi trong tiến trình: gọi thẳng cổng, giữ dạng phản hồi để kiểm tra như cũ.
    if (path.startsWith('/internal/')) return portRequest(app, method, path, opts.body);
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}), ...opts.headers },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
    return { status: res.status, body: (await res.json()) as any };
  }

  const newPhone = () => `09${digits(8)}`;
  const toE164 = (p: string) => `+84${p.slice(1)}`;
  const product = (over: Partial<FakeProduct> & { price?: number; stock?: number } = {}) => fake.addProduct({ price: 100_000, stock: 50, ...over });

  interface PlaceOpts { items?: Array<{ productId: string; variantId?: string; quantity: number }>; phone?: string; payment?: 'COD' | 'BANK_QR' | 'VNPAY'; referralCode?: string; cookie?: object; key?: string; extra?: object; marketingConsent?: boolean; token?: string | null }
  async function place(o: PlaceOpts = {}) {
    const p = o.items ?? [{ productId: product().id, quantity: 1 }];
    const phone = o.phone ?? newPhone();
    // Mặc định đặt bằng một tài khoản khách mới (xem và thao tác đơn qua /my-orders); token null = khách vãng lai.
    const tk = o.token === undefined ? token('CUSTOMER') : o.token ?? undefined;
    const res = await api('POST', '/public/orders', {
      token: tk,
      headers: o.key ? { 'idempotency-key': o.key } : {},
      body: {
        items: p, paymentMethod: o.payment ?? 'COD', referralCode: o.referralCode, cookie: o.cookie,
        customer: { fullName: `IT Khách ${rand(4)}`, phone, email: `it-${rand(6)}@example.com`, province: 'Thành phố Hà Nội', ward: 'Phường Cầu Giấy', addressLine: '12 Trần Thái Tông', marketingConsent: o.marketingConsent },
        ...o.extra,
      },
    });
    return { ...res, phone, token: tk ?? '' };
  }
  const dbOrder = (code: string) => prisma.order.findUniqueOrThrow({ where: { code }, include: { items: true, history: true } });
  // MariaDB trả cột JSON dạng chuỗi nên tự parse.
  const outbox = async (orderId: string) => (await prisma.$queryRawUnsafe<Array<{ event_type: string; payload: string }>>(
    `SELECT event_type, JSON_EXTRACT(payload, '$.payload') AS payload FROM ordering_outbox_events WHERE aggregate_id = ? ORDER BY created_at, id`, orderId,
  )).map((r) => ({ event_type: r.event_type, payload: JSON.parse(r.payload) as any })); // eslint-disable-line @typescript-eslint/no-explicit-any
  const orderCount = (phone: string) => prisma.order.count({ where: { shipPhone: toE164(phone) } });

  /** Đưa đơn vào trạng thái mong muốn bằng API admin (đúng luồng). */
  async function advance(orderId: string, steps: Array<'confirm' | 'ship' | 'deliver' | 'complete'>) {
    for (const s of steps) expect((await api('POST', `/orders/${orderId}/${s}`, { token: admin() })).status).toBe(200);
  }

  beforeAll(async () => {
    await fake.start();
    process.env.DATABASE_URL = DB_URL;
    config = loadConfig({
      DATABASE_URL: DB_URL, RABBITMQ_URL: RABBIT_URL, JWT_PUBLIC_KEY: KEYS.publicKey,
      JWT_ISSUER: 'phucvi-it', OUTBOX_RELAY_ENABLED: 'false',
      ORDER_EXPIRY_ENABLED: 'false', // test gọi runOnce() trực tiếp, không để job tự chạy xen vào
      MAIL_TRANSPORT: 'memory', PUBLIC_BASE_URL: 'https://shop.example.vn',
      VNPAY_TMN_CODE: 'ITTMN001', VNPAY_HASH_SECRET: VNPAY_SECRET, SEPAY_WEBHOOK_KEY: SEPAY_KEY,
    });
    app = await NestFactory.create(withHttpPorts(AppModule.forRoot(config), { urls: { catalog: `${fake.url}/catalog/api`, affiliate: `${fake.url}/affiliate/api`, customer: `${fake.url}/customer/api` }, internalKey: INTERNAL_KEY, timeoutMs: 1500, resilience: { retryAttempts: 2, retryBaseDelayMs: 10, breakerThreshold: 1000, breakerOpenMs: 10_000 } }), { logger: false });
    setupApp(app, { globalPrefix: 'api' });
    await app.listen(0);
    base = `${(await app.getUrl()).replace('[::1]', 'localhost')}/api`;
    prisma = app.get(PrismaService);
    // Tài khoản nhận chuyển khoản không có giá trị mặc định (phải cấu hình thật), nên test tự bảo đảm có: chạy được trên database mới
    // chưa seed (CI). `update: {}` giữ nguyên giá trị nếu đã có.
    for (const [key, value] of [['payment.bank_name', 'Vietcombank'], ['payment.bank_account_no', '0011000000000'], ['payment.bank_account_holder', 'CONG TY PHUC VI FOODS']] as const) {
      await prisma.orderingSetting.upsert({ where: { key }, create: { key, value }, update: {} });
    }
    // Chuyển khoản mặc định tắt (cửa hàng chỉ nhận COD): bật cho các test đơn chuyển khoản, trả lại như cũ sau khi chạy.
    transferBefore = await prisma.orderingSetting.findUnique({ where: { key: 'payment.bank_transfer_enabled' } });
    await prisma.orderingSetting.upsert({ where: { key: 'payment.bank_transfer_enabled' }, create: { key: 'payment.bank_transfer_enabled', value: true }, update: { value: true } });
  });

  beforeEach(() => fake.reset());

  afterAll(async () => {
    if (transferBefore) await prisma.orderingSetting.update({ where: { key: 'payment.bank_transfer_enabled' }, data: { value: transferBefore.value as never } });
    else await prisma.orderingSetting.deleteMany({ where: { key: 'payment.bank_transfer_enabled' } });
    await prisma.$executeRawUnsafe(`DELETE FROM bank_transactions WHERE content LIKE '%ITSEPAY%'`);
    await prisma.$executeRawUnsafe(`DELETE FROM ordering_outbox_events WHERE aggregate_id IN (SELECT id FROM orders WHERE ship_name LIKE 'IT %')`);
    await prisma.$executeRawUnsafe(`DELETE FROM orders WHERE ship_name LIKE 'IT %'`);
    await app.close();
    await fake.stop();
  });

  // ═════════════════════════ Phân quyền ═════════════════════════
  describe('phân quyền', () => {
    it('khách đặt và tra cứu không cần đăng nhập; quản trị cần ADMIN; /me cần AFFILIATE', async () => {
      expect((await api('GET', '/health')).status).toBe(200);
      expect((await place()).status).toBe(201);

      expect((await api('GET', '/orders')).status).toBe(401);
      expect((await api('GET', '/orders', { token: token('AFFILIATE') })).status).toBe(403);
      expect((await api('GET', '/orders/cskh-queue', { token: token('AFFILIATE') })).status).toBe(403);
      expect((await api('POST', `/orders/${uuidv7()}/confirm`, { token: token('AFFILIATE') })).status).toBe(403);
      expect((await api('GET', '/me/orders')).status).toBe(401);
      expect((await api('GET', '/me/orders', { token: admin() })).status).toBe(403);
    });
  });

  // ═════════════════════════ Đặt hàng ═════════════════════════
  describe('đặt hàng', () => {
    it('COD không mã giới thiệu: lấy tên và giá từ catalog, tính ship, ghi sự kiện; không gọi affiliate', async () => {
      const p = product({ price: 220_000, stock: 10, name: 'IT Khô cá lóc 500g' });
      const r = await place({ items: [{ productId: p.id, quantity: 2 }], marketingConsent: true });
      expect(r.status).toBe(201);
      const d = r.body.data;
      expect(d.code).toMatch(ORDER_CODE_REGEX);
      expect(d).toMatchObject({ status: 'PLACED', paymentMethod: 'COD', paymentStatus: 'PENDING', subtotalAmount: 440_000, shippingFee: 30_000, totalAmount: 470_000, replayed: false });
      expect(d.items).toEqual([{ productId: p.id, variantId: null, variantName: null, name: 'IT Khô cá lóc 500g', unitPrice: 220_000, quantity: 2, lineTotal: 440_000 }]);
      expect(d.transferInstructions).toBeUndefined();

      expect(fake.calls.resolve).toBe(0); // không có mã thì không cần hỏi affiliate
      expect(fake.stockOf(p.id)).toBe(8);
      expect(fake.lastUpsert).toMatchObject({ phone: toE164(r.phone), marketingConsent: true, firstAffiliateId: null, province: 'Thành phố Hà Nội' });

      const o = await dbOrder(d.code);
      expect(o).toMatchObject({ status: 1, paymentMethod: 1, paymentStatus: 1, shipPhone: toE164(r.phone), affiliateId: null });
      expect(o.customerId).toBe(fake.customers.get(toE164(r.phone)));
      expect(o.history).toHaveLength(1);
      expect(o.history[0]).toMatchObject({ fromStatus: null, toStatus: 1, actorType: 2 });

      const ev = await outbox(o.id);
      expect(ev.map((e) => e.event_type)).toEqual(['ordering.order.placed']);
      expect(ev[0].payload).toMatchObject({
        orderId: o.id, code: d.code, subtotalAmount: 440_000, shippingFee: 30_000, totalAmount: 470_000, affiliateId: null,
        commissionRateBps: null, items: [{ productId: p.id, quantity: 2 }],
      });
    });

    it('miễn phí ship từ 500.000đ (theo cấu hình), đúng ranh giới', async () => {
      const a = await place({ items: [{ productId: product({ price: 499_999 }).id, quantity: 1 }] });
      const b = await place({ items: [{ productId: product({ price: 500_000 }).id, quantity: 1 }] });
      expect(a.body.data.shippingFee).toBe(30_000);
      expect(b.body.data.shippingFee).toBe(0);
      expect(b.body.data.totalAmount).toBe(500_000);
    });

    it('chuyển khoản QR: chờ thanh toán, trả hướng dẫn chuyển khoản với nội dung là mã đơn', async () => {
      const r = await place({ payment: 'BANK_QR', items: [{ productId: product({ price: 200_000 }).id, quantity: 1 }] });
      expect(r.status).toBe(201);
      expect(r.body.data).toMatchObject({ paymentMethod: 'BANK_QR', paymentStatus: 'UNPAID' });
      expect(r.body.data.transferInstructions).toEqual({
        bankName: 'Vietcombank', accountNo: '0011000000000', accountHolder: 'CONG TY PHUC VI FOODS', amount: 230_000, content: r.body.data.code,
        dueAt: expect.any(String), // hạn thanh toán
      });
    });

    it('mã CTV hợp lệ: lưu ghi nhận vào đơn, sự kiện mang tỷ lệ hoa hồng, nguồn đầu tiên của khách', async () => {
      const aff = fake.addAffiliate({ code: `it${rand(6)}`, rate: 1200, linkId: uuidv7() });
      const r = await place({ referralCode: aff.code.toUpperCase(), cookie: { code: aff.code, channelCode: 'facebook', clickedAt: new Date().toISOString(), maxAgeDays: 30 } });
      expect(r.status).toBe(201);
      expect(fake.lastResolve).toMatchObject({ referralCode: aff.code, customerPhone: toE164(r.phone), cookie: { code: aff.code, channelCode: 'facebook' } });

      const o = await dbOrder(r.body.data.code);
      expect(o).toMatchObject({ affiliateId: aff.id, linkId: aff.linkId, channelCode: 'facebook', referralCodeUsed: aff.code, attributionSource: 2, isSelfPurchase: false });
      expect(fake.lastUpsert).toMatchObject({ firstAffiliateId: aff.id, firstChannelCode: 'facebook' });
      expect((await outbox(o.id))[0].payload).toMatchObject({ affiliateId: aff.id, commissionRateBps: 1200, attributionSource: 'CODE', channelCode: 'facebook' });
    });

    it('CTV tự mua: giữ liên kết nhưng không có hoa hồng và không tính nguồn đầu tiên', async () => {
      const aff = fake.addAffiliate({ code: `it${rand(6)}` });
      const r = await place({ referralCode: aff.code, phone: `0${aff.phone.slice(3)}` });
      const o = await dbOrder(r.body.data.code);
      expect(o).toMatchObject({ affiliateId: aff.id, isSelfPurchase: true });
      expect(fake.lastUpsert).toMatchObject({ firstAffiliateId: null });
      expect((await outbox(o.id))[0].payload).toMatchObject({ isSelfPurchase: true, commissionRateBps: null });
    });

    it('hợp đồng CTV hết hạn: đơn tính khách vãng lai nhưng vẫn giữ mã khách đã nhập', async () => {
      const aff = fake.addAffiliate({ code: `it${rand(6)}`, expired: true });
      const r = await place({ referralCode: aff.code });
      const o = await dbOrder(r.body.data.code);
      expect(o).toMatchObject({ affiliateId: null, attributionSource: null, referralCodeUsed: aff.code, isSelfPurchase: false });
      expect((await outbox(o.id))[0].payload).toMatchObject({ affiliateId: null, commissionRateBps: null });
    });

    it('cùng sản phẩm hai phân loại là hai dòng đơn, ghi tên phân loại; cùng phân loại thì gộp', async () => {
      const p = product({ price: 100_000, stock: 100, name: 'IT Vợt' });
      const v1 = uuidv7(), v2 = uuidv7();
      fake.variantNames.set(v1, 'Tím / 16mm');
      fake.variantNames.set(v2, 'Đỏ / 14mm');
      const r = await place({ items: [{ productId: p.id, variantId: v1, quantity: 1 }, { productId: p.id, variantId: v2, quantity: 2 }, { productId: p.id, variantId: v1, quantity: 1 }] });
      expect(r.status).toBe(201);
      expect(r.body.data.items).toEqual(expect.arrayContaining([
        expect.objectContaining({ productId: p.id, variantId: v1, variantName: 'Tím / 16mm', name: 'IT Vợt (Tím / 16mm)', quantity: 2 }),
        expect.objectContaining({ productId: p.id, variantId: v2, variantName: 'Đỏ / 14mm', name: 'IT Vợt (Đỏ / 14mm)', quantity: 2 }),
      ]));
      expect(r.body.data.items).toHaveLength(2);
      expect(r.body.data.subtotalAmount).toBe(400_000);
    });

    it('không tin dữ liệu giá, tên, tổng tiền từ client; gộp dòng trùng sản phẩm; kiểm tra đầu vào', async () => {
      const p = product({ price: 50_000, stock: 5000 });
      expect((await place({ items: [{ productId: p.id, quantity: 1 }], extra: { totalAmount: 1 } })).status).toBe(400);
      expect((await api('POST', '/public/orders', { body: { items: [{ productId: p.id, quantity: 1, unitPrice: 1 }], paymentMethod: 'COD', customer: { fullName: 'IT x', phone: newPhone(), email: 'itx@example.com', province: 'a', ward: 'b', addressLine: 'c' } } })).status).toBe(400);

      const merged = await place({ items: [{ productId: p.id, quantity: 2 }, { productId: p.id, quantity: 3 }] });
      expect(merged.body.data.items).toEqual([expect.objectContaining({ productId: p.id, quantity: 5, lineTotal: 250_000 })]);
      expect((await place({ items: [{ productId: p.id, quantity: 600 }, { productId: p.id, quantity: 500 }] })).status).toBe(400); // tổng > 1000

      const bad = (customer: object) => api('POST', '/public/orders', { body: { items: [{ productId: p.id, quantity: 1 }], paymentMethod: 'COD', customer } });
      const ok = { fullName: 'IT Tên', phone: newPhone(), province: 'a', ward: 'b', addressLine: 'c' };
      expect((await bad({ ...ok, phone: '123' })).status).toBe(400);
      expect((await bad({ ...ok, addressLine: '' })).status).toBe(400);
      expect((await bad({ ...ok, fullName: 'A' })).status).toBe(400);
      expect((await place({ items: [] })).status).toBe(400);
      expect((await api('POST', '/public/orders', { body: { items: [{ productId: p.id, quantity: 1 }], paymentMethod: 'BITCOIN', customer: ok } })).status).toBe(400);
    });

    it('hết hàng: 409 kèm số còn lại, không tạo đơn; sản phẩm không còn bán: 422', async () => {
      const low = product({ stock: 2 });
      const r = await place({ items: [{ productId: low.id, quantity: 3 }] });
      expect(r.status).toBe(409);
      expect(r.body.error).toMatchObject({ code: 'CONFLICT', details: [{ productId: low.id, requested: 3, available: 2 }] });
      expect(await orderCount(r.phone)).toBe(0);
      expect(fake.stockOf(low.id)).toBe(2);

      const gone = product({ available: false });
      const r2 = await place({ items: [{ productId: gone.id, quantity: 1 }] });
      expect(r2.status).toBe(422);
      expect(await orderCount(r2.phone)).toBe(0);
    });

    it('affiliate lỗi khi khách có mã: 503, không tạo đơn, chưa động tới khách hay kho', async () => {
      const aff = fake.addAffiliate({ code: `it${rand(6)}` });
      const p = product({ stock: 5 });
      fake.mode.affiliate = 'down';
      const r = await place({ items: [{ productId: p.id, quantity: 1 }], referralCode: aff.code });
      expect(r.status).toBe(503);
      expect(r.body.error.code).toBe('SERVICE_UNAVAILABLE');
      expect(await orderCount(r.phone)).toBe(0);
      expect(fake.calls.upsert).toBe(0);
      expect(fake.calls.reserve).toBe(0);
      expect(fake.stockOf(p.id)).toBe(5);
    });

    it('affiliate lỗi nhưng khách KHÔNG có mã: vẫn đặt được bình thường', async () => {
      fake.mode.affiliate = 'down';
      expect((await place()).status).toBe(201);
    });

    it('customer lỗi: 503, chưa giữ hàng; catalog lỗi: 503, không tạo đơn', async () => {
      const p = product({ stock: 5 });
      fake.mode.customer = 'down';
      const r = await place({ items: [{ productId: p.id, quantity: 1 }] });
      expect(r.status).toBe(503);
      expect(fake.calls.reserve).toBe(0);
      expect(fake.stockOf(p.id)).toBe(5);

      fake.reset();
      fake.mode.catalog = 'down';
      const r2 = await place({ items: [{ productId: p.id, quantity: 1 }] });
      expect(r2.status).toBe(503);
      expect(await orderCount(r2.phone)).toBe(0);
    });

    it('lỗi tạm thời 503 của catalog, customer, affiliate: tự thử lại, đơn vẫn thành công, kho chỉ trừ MỘT lần', async () => {
      const aff = fake.addAffiliate({ code: `it${rand(6)}` });
      const p = product({ stock: 5 });
      fake.failNext = { catalog: 1, customer: 1, affiliate: 1 };
      const r = await place({ items: [{ productId: p.id, quantity: 2 }], referralCode: aff.code });
      expect(r.status).toBe(201);
      expect(fake.calls).toMatchObject({ reserve: 1, upsert: 1, resolve: 1 }); // lần 503 bị chặn trước khi vào xử lý
      expect(fake.stockOf(p.id)).toBe(3);
      expect(await orderCount(r.phone)).toBe(1);
    });

    it('lỗi tạm thời kéo dài quá số lần thử: vẫn 503 như cũ, chưa giữ hàng', async () => {
      const p = product({ stock: 5 });
      fake.failNext.customer = 5; // nhiều hơn số lần thử (2)
      const r = await place({ items: [{ productId: p.id, quantity: 1 }] });
      expect(r.status).toBe(503);
      expect(fake.calls.reserve).toBe(0);
      expect(fake.stockOf(p.id)).toBe(5);
    });

    it('service phụ thuộc treo: hết thời gian chờ thì trả 503 thay vì treo theo', async () => {
      fake.mode.customer = 'hang';
      const started = Date.now();
      const r = await place();
      expect(r.status).toBe(503);
      expect(Date.now() - started).toBeLessThan(3500); // DOWNSTREAM_TIMEOUT_MS = 1500
    });

    it('tạo đơn thất bại SAU khi đã giữ hàng: tự trả hàng về kho (bồi hoàn)', async () => {
      const bad = product({ price: -1, stock: 10 }); // giá âm vi phạm CHECK của DB khi lưu dòng đơn
      const r = await place({ items: [{ productId: bad.id, quantity: 2 }] });
      expect(r.status).toBeGreaterThanOrEqual(400);
      expect(fake.calls.reserve).toBe(1);
      expect(fake.calls.release).toBe(1);
      expect(fake.stockOf(bad.id)).toBe(10); // đã trả lại
      expect(await orderCount(r.phone)).toBe(0);
    });

    it('Idempotency-Key: gửi lại cùng khóa trả đúng đơn cũ, không giữ hàng hay tạo đơn lần hai', async () => {
      const p = product({ stock: 10 });
      const key = `chk-${rand(12)}`;
      const first = await place({ key, items: [{ productId: p.id, quantity: 2 }] });
      expect(first.status).toBe(201);
      const again = await place({ key, items: [{ productId: p.id, quantity: 2 }], phone: first.phone });
      expect(again.status).toBe(200);
      expect(again.body.data).toMatchObject({ code: first.body.data.code, replayed: true });
      expect(fake.calls.reserve).toBe(1);
      expect(fake.stockOf(p.id)).toBe(8);
      expect(await orderCount(first.phone)).toBe(1);
      expect((await place({ key: 'ngan' })).status).toBe(400);
    });

    it('nhiều yêu cầu song song cùng Idempotency-Key: chỉ một đơn, tồn kho chỉ trừ một lần', async () => {
      const p = product({ stock: 10 });
      const key = `par-${rand(12)}`;
      const phone = newPhone();
      const results = await Promise.all(Array.from({ length: 6 }, () => place({ key, phone, items: [{ productId: p.id, quantity: 3 }] })));
      expect(results.every((r) => r.status === 200 || r.status === 201)).toBe(true);
      expect(results.filter((r) => r.status === 201)).toHaveLength(1);
      expect(new Set(results.map((r) => r.body.data.code)).size).toBe(1);
      expect(await orderCount(phone)).toBe(1);
      expect(fake.stockOf(p.id)).toBe(7);
    });

    it('mã đơn không trùng giữa nhiều đơn', async () => {
      const codes = (await Promise.all(Array.from({ length: 12 }, () => place()))).map((r) => r.body.data.code);
      expect(new Set(codes).size).toBe(12);
    });
  });

  // ═════════════════════════ Khách tra cứu và tự thao tác ═════════════════════════
  // ═════════════════════════ Hạn thanh toán và tự hủy đơn quá hạn ═════════════════════════
  describe('hạn thanh toán đơn chuyển khoản', () => {
    const expiry = () => app.get(OrderExpiryService);
    const dueNow = (id: string, minutesAgo = 5) => prisma.order.update({ where: { id }, data: { paymentDueAt: new Date(Date.now() - minutesAgo * 60_000) } });
    const statusOf = async (code: string) => OrderStatusCodec.toName((await dbOrder(code)).status);

    it('đơn chuyển khoản có hạn = lúc đặt + 24 giờ (mặc định); COD không có hạn; khách thấy hạn trong hướng dẫn chuyển khoản', async () => {
      const qr = await place({ payment: 'BANK_QR' });
      const o = await dbOrder(qr.body.data.code);
      expect(o.paymentDueAt!.getTime() - o.placedAt.getTime()).toBe(24 * 60 * 60_000);
      expect(new Date(qr.body.data.transferInstructions.dueAt).getTime()).toBe(o.paymentDueAt!.getTime());
      expect((await dbOrder((await place()).body.data.code)).paymentDueAt).toBeNull();
      const detail = await api('GET', `/orders/${o.id}`, { token: admin() });
      expect(new Date(detail.body.data.paymentDueAt).getTime()).toBe(o.paymentDueAt!.getTime());
    });

    it('quá hạn chưa thanh toán: tự hủy, ghi lịch sử do HỆ THỐNG, lý do rõ ràng, phát sự kiện để catalog trả hàng', async () => {
      const r = await place({ payment: 'BANK_QR' });
      const o = await dbOrder(r.body.data.code);
      await dueNow(o.id);

      expect(await expiry().runOnce()).toBeGreaterThanOrEqual(1);
      const after = await dbOrder(r.body.data.code);
      expect(OrderStatusCodec.toName(after.status)).toBe('CANCELLED');
      expect(after.cancelReason).toBe(EXPIRED_PAYMENT_REASON);
      expect(after.cancelledAt).not.toBeNull();
      const last = [...after.history!].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()).at(-1)!;
      expect(last).toMatchObject({ actorType: 1, actorId: null, note: EXPIRED_PAYMENT_REASON }); // ActorType SYSTEM = 1
      const events = await outbox(o.id);
      expect(events.at(-1)).toMatchObject({ event_type: 'ordering.order.status_changed', payload: { fromStatus: 'PLACED', toStatus: 'CANCELLED', actorType: 'SYSTEM', actorId: null } });

      await expiry().runOnce(); // lần sau không hủy lại
      expect(await prisma.orderStatusHistory.count({ where: { orderId: o.id, toStatus: OrderStatusCodec.toCode('CANCELLED') } })).toBe(1);
    });

    it('đơn đã CONFIRMED nhưng chưa thanh toán cũng bị hủy khi quá hạn', async () => {
      const r = await place({ payment: 'BANK_QR' });
      const o = await dbOrder(r.body.data.code);
      await advance(o.id, ['confirm']);
      await dueNow(o.id);
      await expiry().runOnce();
      expect(await statusOf(r.body.data.code)).toBe('CANCELLED');
    });

    it('KHÔNG hủy: chưa tới hạn, COD, đã thanh toán (dù quá hạn), đơn đã giao vận chuyển', async () => {
      const future = await dbOrder((await place({ payment: 'BANK_QR' })).body.data.code);
      const cod = await dbOrder((await place()).body.data.code);
      await dueNow(cod.id); // COD có đặt hạn tay cũng không hủy

      const paid = await dbOrder((await place({ payment: 'BANK_QR' })).body.data.code);
      expect((await api('POST', `/orders/${paid.id}/payment`, { token: admin(), body: { status: 'PAID' } })).status).toBe(200);
      await dueNow(paid.id);

      const shipping = await dbOrder((await place({ payment: 'BANK_QR' })).body.data.code);
      expect((await api('POST', `/orders/${shipping.id}/payment`, { token: admin(), body: { status: 'PAID' } })).status).toBe(200);
      await advance(shipping.id, ['confirm', 'ship']);
      await dueNow(shipping.id);

      await expiry().runOnce();
      expect(await statusOf(future.code)).toBe('PLACED');
      expect(await statusOf(cod.code)).toBe('PLACED');
      expect(await statusOf(paid.code)).toBe('PLACED');
      expect(await statusOf(shipping.code)).toBe('SHIPPING');
    });

    it('thanh toán xong trước khi job chạy thì đơn được giữ lại (không hủy nhầm đơn đã trả tiền)', async () => {
      const r = await place({ payment: 'BANK_QR' });
      const o = await dbOrder(r.body.data.code);
      await dueNow(o.id);
      expect((await api('POST', `/orders/${o.id}/payment`, { token: admin(), body: { status: 'PAID' } })).status).toBe(200);
      await expiry().runOnce();
      expect(await statusOf(r.body.data.code)).toBe('PLACED');
    });

    it('tiền về đúng lúc job đang hủy (job đã đọc đơn lúc chưa trả): lần hủy thua, đơn giữ nguyên', async () => {
      const r = await place({ payment: 'BANK_QR' });
      await dueNow((await dbOrder(r.body.data.code)).id);
      const stale = await dbOrder(r.body.data.code); // job đọc đơn lúc còn UNPAID
      expect((await api('POST', `/orders/${stale.id}/payment`, { token: admin(), body: { status: 'PAID' } })).status).toBe(200);
      await expect(app.get(OrdersService).transition(stale, 'CANCELLED', { type: 'SYSTEM', id: null }, { reason: EXPIRED_PAYMENT_REASON, onlyIfUnpaid: true }))
        .rejects.toMatchObject({ code: 'CONFLICT' });
      expect(await statusOf(r.body.data.code)).toBe('PLACED');
    });

    it('hạn giữ hàng mặc định 24 giờ khi chưa cấu hình', async () => {
      expect(await app.get(SettingsService).paymentHoldMinutes()).toBe(1_440);
    });
  });

  // ═════════════════════════ API nội bộ: kiểm tra đơn tồn tại ═════════════════════════
  describe('API nội bộ: đơn có tồn tại không', () => {
    const existence = (body: object, key: string | null = INTERNAL_KEY) =>
      api('POST', '/internal/orders/existence', { body, headers: key ? { 'x-internal-key': key } : {} });

    it('dữ liệu sai bị từ chối', async () => {
      expect((await existence({ orderIds: [] })).status).toBe(400);
      expect((await existence({ orderIds: ['abc'] })).status).toBe(400);
      expect((await existence({ orderIds: Array.from({ length: 501 }, () => uuidv7()) })).status).toBe(400);
    });

    it('chỉ trả về những mã có đơn thật', async () => {
      const a = await dbOrder((await place()).body.data.code);
      const b = await dbOrder((await place()).body.data.code);
      const ghost = uuidv7();
      const r = await existence({ orderIds: [a.id, ghost, b.id, a.id] });
      expect(r.status).toBe(200);
      expect(r.body.data.existing.sort()).toEqual([a.id, b.id].sort());
    });
  });

  describe('khách tra cứu và tự thao tác', () => {
    it('chỉ chủ đơn xem được đơn ở /my-orders; người khác 404, chưa đăng nhập 401; không lộ ghi nhận CTV; API tra cứu bằng SĐT đã bỏ', async () => {
      const aff = fake.addAffiliate({ code: `it${rand(6)}` });
      const placed = await place({ referralCode: aff.code });
      const code = placed.body.data.code;

      const r = await api('GET', `/my-orders/${code}`, { token: placed.token });
      expect(r.status).toBe(200);
      expect(r.body.data).toMatchObject({ code, status: 'PLACED' });
      expect(JSON.stringify(r.body.data)).not.toMatch(new RegExp(`${aff.code}|affiliateId|customerId`));
      expect(r.body.data.history).toEqual([{ status: 'PLACED', at: expect.any(String) }]);

      expect((await api('GET', `/my-orders/${code}`, { token: token('CUSTOMER') })).status).toBe(404);
      expect((await api('GET', `/my-orders/${code}`)).status).toBe(401);
      expect((await api('GET', `/public/orders/${code}?phone=${placed.phone}`)).status).toBe(404);
    });

    it('khách tự hủy khi chưa giao: CANCELLED, phát sự kiện (catalog sẽ trả hàng); đã giao vận chuyển thì không hủy được', async () => {
      const a = await place();
      const cancelled = await api('POST', `/my-orders/${a.body.data.code}/cancel`, { token: a.token, body: { reason: 'Đổi ý' } });
      expect(cancelled.status).toBe(200);
      expect(cancelled.body.data.status).toBe('CANCELLED');
      const o = await dbOrder(a.body.data.code);
      expect(o).toMatchObject({ status: 6, cancelReason: 'Đổi ý' });
      expect(o.cancelledAt).toBeTruthy();
      const ev = (await outbox(o.id)).find((e) => e.event_type === 'ordering.order.status_changed')!;
      expect(ev.payload).toMatchObject({ orderId: o.id, fromStatus: 'PLACED', toStatus: 'CANCELLED', actorType: 'CUSTOMER', receivedBy: null });
      expect((await api('POST', `/my-orders/${a.body.data.code}/cancel`, { token: a.token, body: {} })).status).toBe(422); // đã hủy

      const b = await place();
      await advance((await dbOrder(b.body.data.code)).id, ['confirm', 'ship']);
      expect((await api('POST', `/my-orders/${b.body.data.code}/cancel`, { token: b.token, body: {} })).status).toBe(422);
      expect((await api('POST', `/my-orders/${b.body.data.code}/cancel`, { token: token('CUSTOMER'), body: {} })).status).toBe(404);
    });

    it('khách xác nhận đã nhận hàng: chỉ khi đã giao; COMPLETED, ghi receivedBy CUSTOMER và phát sự kiện cho affiliate', async () => {
      const r = await place();
      const code = r.body.data.code;
      const id = (await dbOrder(code)).id;
      expect((await api('POST', `/my-orders/${code}/confirm-received`, { token: r.token })).status).toBe(422); // chưa giao
      await advance(id, ['confirm', 'ship', 'deliver']);
      expect((await api('POST', `/my-orders/${code}/confirm-received`, { token: token('CUSTOMER') })).status).toBe(404); // đơn của người khác

      const done = await api('POST', `/my-orders/${code}/confirm-received`, { token: r.token });
      expect(done.status).toBe(200);
      expect(done.body.data.status).toBe('COMPLETED');
      const o = await dbOrder(code);
      expect(o).toMatchObject({ status: 5, receivedBy: 1 }); // CUSTOMER
      expect(o.completedAt).toBeTruthy();
      const last = (await outbox(id)).filter((e) => e.event_type === 'ordering.order.status_changed').pop()!;
      expect(last.payload).toMatchObject({ toStatus: 'COMPLETED', actorType: 'CUSTOMER', receivedBy: 'CUSTOMER' });
      expect((await api('POST', `/my-orders/${code}/confirm-received`, { token: r.token })).status).toBe(422); // đã hoàn tất
    });
  });

  // ═════════════════════════ Quản trị đơn hàng ═════════════════════════
  describe('quản trị đơn hàng', () => {
    it('danh sách: lọc theo trạng thái, thanh toán, CTV; tìm theo mã, tên, SĐT; phân trang; chi tiết đầy đủ', async () => {
      const t = admin();
      const aff = fake.addAffiliate({ code: `it${rand(6)}` });
      const a = await place({ referralCode: aff.code, payment: 'BANK_QR' });
      const b = await place({ referralCode: aff.code });
      const id = (await dbOrder(a.body.data.code)).id;

      const byAff = await api('GET', `/orders?filter[affiliateId]=${aff.id}&sort=placedAt`, { token: t });
      expect(byAff.status).toBe(200);
      expect(byAff.body.data.map((o: any) => o.code)).toEqual([a.body.data.code, b.body.data.code]);
      expect((await api('GET', `/orders?filter[affiliateId]=${aff.id}&filter[paymentMethod]=BANK_QR`, { token: t })).body.data.map((o: any) => o.code)).toEqual([a.body.data.code]);
      expect((await api('GET', `/orders?q=${a.body.data.code}`, { token: t })).body.data).toHaveLength(1);
      expect((await api('GET', `/orders?q=${encodeURIComponent(toE164(b.phone))}`, { token: t })).body.data.map((o: any) => o.code)).toEqual([b.body.data.code]);
      expect((await api('GET', `/orders?filter[affiliateId]=${aff.id}&pageSize=1&page=2&sort=placedAt`, { token: t })).body.meta.pagination).toMatchObject({ page: 2, pageSize: 1, total: 2 });
      expect((await api('GET', '/orders?filter[status]=4', { token: t })).status).toBe(400); // lọc bằng tên, không bằng mã số
      expect((await api('GET', '/orders?sort=shipPhone', { token: t })).status).toBe(400);

      const d = (await api('GET', `/orders/${id}`, { token: t })).body.data;
      expect(d).toMatchObject({ code: a.body.data.code, status: 'PLACED', paymentStatus: 'UNPAID', attribution: { affiliateId: aff.id, source: 'CODE', referralCodeUsed: aff.code } });
      expect(d.shipping.phone).toBe(toE164(a.phone));
      expect(d.items).toHaveLength(1);
      expect(d.history).toHaveLength(1);
      expect((await api('GET', `/orders/${uuidv7()}`, { token: t })).status).toBe(404);
      expect((await api('GET', '/orders/abc', { token: t })).status).toBe(400);
    });

    it('luồng đầy đủ PLACED -> CONFIRMED -> SHIPPING -> DELIVERED -> COMPLETED: mốc thời gian, lịch sử, sự kiện từng bước', async () => {
      const t = admin();
      const adminId = uuidv7();
      const ta = token('ADMIN', adminId);
      const r = await place();
      const id = (await dbOrder(r.body.data.code)).id;

      const steps: Array<[string, string]> = [['confirm', 'CONFIRMED'], ['ship', 'SHIPPING'], ['deliver', 'DELIVERED'], ['complete', 'COMPLETED']];
      for (const [action, status] of steps) {
        const res = await api('POST', `/orders/${id}/${action}`, { token: ta });
        expect(res.status).toBe(200);
        expect(res.body.data.status).toBe(status);
      }
      const o = await dbOrder(r.body.data.code);
      expect(o).toMatchObject({ status: 5, receivedBy: 2 }); // ADMIN xác nhận sau khi CSKH xử lý
      expect(o.deliveredAt).toBeTruthy();
      expect(o.completedAt).toBeTruthy();
      expect(o.history.map((h) => h.toStatus).sort()).toEqual([1, 2, 3, 4, 5]);
      expect(o.history.find((h) => h.toStatus === 2)).toMatchObject({ actorType: 3, actorId: adminId });

      const events = (await outbox(id)).filter((e) => e.event_type === 'ordering.order.status_changed');
      expect(events.map((e) => e.payload.toStatus)).toEqual(['CONFIRMED', 'SHIPPING', 'DELIVERED', 'COMPLETED']);
      expect(events[3].payload).toMatchObject({ fromStatus: 'DELIVERED', receivedBy: 'ADMIN', actorId: adminId });
      void t;
    });

    it('chặn chuyển trạng thái sai luồng', async () => {
      const t = admin();
      const id = (await dbOrder((await place()).body.data.code)).id;
      const act = (a: string, body?: object) => api('POST', `/orders/${id}/${a}`, { token: t, body });
      for (const a of ['ship', 'deliver', 'complete']) expect((await act(a)).status).toBe(422); // phải CONFIRMED trước
      expect((await act('return', { reason: 'Khách trả' })).status).toBe(422); // chỉ trả được đơn đã giao
      expect((await act('confirm')).status).toBe(200);
      expect((await act('confirm')).status).toBe(422);
      expect((await act('cancel', { reason: 'Hết hàng thực tế' })).status).toBe(200);
      for (const a of ['confirm', 'ship', 'deliver', 'complete']) expect((await act(a)).status).toBe(422); // CANCELLED là cuối
      expect((await act('cancel', { reason: 'ab' })).status).toBe(400); // lý do quá ngắn
      expect((await api('POST', `/orders/${uuidv7()}/confirm`, { token: t })).status).toBe(404);
    });

    it('hủy và trả hàng: ghi lý do, mốc thời gian, sự kiện', async () => {
      const t = admin();
      const c = (await dbOrder((await place()).body.data.code)).id;
      const cancelled = await api('POST', `/orders/${c}/cancel`, { token: t, body: { reason: 'Khách không nghe máy' } });
      expect(cancelled.body.data).toMatchObject({ status: 'CANCELLED', cancelReason: 'Khách không nghe máy' });
      expect(cancelled.body.data.cancelledAt).toBeTruthy();

      const rid = (await dbOrder((await place()).body.data.code)).id;
      await advance(rid, ['confirm', 'ship', 'deliver']);
      const returned = await api('POST', `/orders/${rid}/return`, { token: t, body: { reason: 'Hàng không đúng mô tả' } });
      expect(returned.body.data).toMatchObject({ status: 'RETURNED', cancelReason: 'Hàng không đúng mô tả' });
      expect(returned.body.data.returnedAt).toBeTruthy();
      expect((await outbox(rid)).pop()!.payload).toMatchObject({ toStatus: 'RETURNED', fromStatus: 'DELIVERED' });
    });

    it('nhiều admin cùng chuyển một đơn: chỉ một thao tác thành công', async () => {
      const id = (await dbOrder((await place()).body.data.code)).id;
      const results = await Promise.all(Array.from({ length: 6 }, () => api('POST', `/orders/${id}/confirm`, { token: admin() })));
      expect(results.filter((r) => r.status === 200)).toHaveLength(1);
      expect(results.filter((r) => r.status === 409 || r.status === 422)).toHaveLength(5);
      expect((await prisma.orderStatusHistory.count({ where: { orderId: id, toStatus: 2 } }))).toBe(1);
      expect((await outbox(id)).filter((e) => e.payload.toStatus === 'CONFIRMED')).toHaveLength(1);
    });

    it('đơn chuyển khoản phải được xác nhận ĐÃ THANH TOÁN mới giao được; quy tắc trạng thái thanh toán', async () => {
      const t = admin();
      const r = await place({ payment: 'BANK_QR' });
      const id = (await dbOrder(r.body.data.code)).id;
      await advance(id, ['confirm']);
      const blocked = await api('POST', `/orders/${id}/ship`, { token: t });
      expect(blocked.status).toBe(422);
      expect(blocked.body.error.message).toContain('thanh toán');

      expect((await api('POST', `/orders/${id}/payment`, { token: t, body: { status: 'REFUNDED' } })).status).toBe(422); // chưa thanh toán thì không hoàn
      const paid = await api('POST', `/orders/${id}/payment`, { token: t, body: { status: 'PAID', note: 'VCB 25/11' } });
      expect(paid.status).toBe(200);
      expect(paid.body.data.paymentStatus).toBe('PAID');
      expect((await api('POST', `/orders/${id}/payment`, { token: t, body: { status: 'PAID' } })).status).toBe(422); // đã thanh toán
      expect((await api('POST', `/orders/${id}/ship`, { token: t })).status).toBe(200);

      const note = (await prisma.orderStatusHistory.findMany({ where: { orderId: id }, orderBy: { createdAt: 'asc' } })).find((h) => h.fromStatus === h.toStatus);
      expect(note?.note).toBe('Thanh toán: UNPAID -> PAID (VCB 25/11)');
      expect((await outbox(id)).filter((e) => e.event_type === 'ordering.order.status_changed')).toHaveLength(2); // đổi thanh toán không phát sự kiện trạng thái

      expect((await api('POST', `/orders/${id}/payment`, { token: t, body: { status: 'REFUNDED' } })).body.data.paymentStatus).toBe('REFUNDED');
      expect((await api('POST', `/orders/${id}/payment`, { token: t, body: { status: 'LOST' } })).status).toBe(400);
    });

    it('COD ghi nhận đã thu tiền; không ghi nhận thanh toán cho đơn đã hủy', async () => {
      const t = admin();
      const id = (await dbOrder((await place()).body.data.code)).id;
      expect((await api('POST', `/orders/${id}/payment`, { token: t, body: { status: 'PAID' } })).body.data.paymentStatus).toBe('PAID');

      const c = (await dbOrder((await place()).body.data.code)).id;
      await api('POST', `/orders/${c}/cancel`, { token: t, body: { reason: 'Khách hủy' } });
      expect((await api('POST', `/orders/${c}/payment`, { token: t, body: { status: 'PAID' } })).status).toBe(422);
    });
  });

  // ═════════════════════════ CSKH ═════════════════════════
  describe('hàng chờ CSKH', () => {
    it('đơn đã giao chưa hoàn tất, lâu nhất lên đầu, kèm số ngày chờ và ghi chú liên hệ gần nhất', async () => {
      const t = admin();
      const adminId = uuidv7();
      const ta = token('ADMIN', adminId);
      const placed = [await place(), await place(), await place()];
      const orders = await Promise.all(placed.map((p) => dbOrder(p.body.data.code)));
      // Đặt mốc giao rất xa trong quá khứ để các đơn này đứng đầu hàng chờ, bất kể dữ liệu mẫu.
      const dayMs = 86_400_000;
      const base = Date.UTC(2020, 0, 1);
      await prisma.order.update({ where: { id: orders[0].id }, data: { status: 4, deliveredAt: new Date(base + 31 * dayMs) } }); // giao sau
      await prisma.order.update({ where: { id: orders[1].id }, data: { status: 4, deliveredAt: new Date(base) } }); // giao lâu nhất
      // đơn thứ ba chưa giao: không được có mặt

      const empty = await api('POST', `/orders/${orders[1].id}/care-notes`, { token: ta, body: { note: '' } });
      expect(empty.status).toBe(400);
      expect((await api('POST', `/orders/${orders[1].id}/care-notes`, { token: ta, body: { note: 'Gọi lần 1 chưa nghe máy', contactChannel: 'CALL' } })).status).toBe(201);
      const second = await api('POST', `/orders/${orders[1].id}/care-notes`, { token: ta, body: { note: 'Nhắn Zalo, khách hẹn mai trả lời', contactChannel: 'ZALO' } });
      expect(second.body.data).toMatchObject({ contactChannel: 'ZALO', createdBy: adminId });
      expect((await api('POST', `/orders/${orders[1].id}/care-notes`, { token: ta, body: { note: 'x', contactChannel: 'FAX' } })).status).toBe(400);
      expect((await api('POST', `/orders/${uuidv7()}/care-notes`, { token: ta, body: { note: 'x' } })).status).toBe(404);

      const q = await api('GET', '/orders/cskh-queue?pageSize=50', { token: t });
      expect(q.status).toBe(200);
      const codes = q.body.data.map((o: any) => o.code);
      expect(codes.slice(0, 2)).toEqual([orders[1].code, orders[0].code]); // lâu nhất trước
      expect(codes).not.toContain(orders[2].code);
      const top = q.body.data[0];
      expect(top).toMatchObject({ careNoteCount: 2, lastCareNote: { note: 'Nhắn Zalo, khách hẹn mai trả lời', contactChannel: 'ZALO' } });
      expect(top.daysWaiting).toBeGreaterThan(2000);
      expect(q.body.data[1]).toMatchObject({ careNoteCount: 0, lastCareNote: null });
      expect(q.body.meta.pagination.total).toBeGreaterThanOrEqual(2);

      // Sau khi admin chuyển COMPLETED thì rời khỏi hàng chờ; chi tiết đơn có ghi chú CSKH.
      expect((await api('POST', `/orders/${orders[1].id}/complete`, { token: t })).status).toBe(200);
      expect((await api('GET', '/orders/cskh-queue?pageSize=50', { token: t })).body.data.map((o: any) => o.code)).not.toContain(orders[1].code);
      expect((await api('GET', `/orders/${orders[1].id}`, { token: t })).body.data.careNotes.map((n: any) => n.note)).toEqual(['Gọi lần 1 chưa nghe máy', 'Nhắn Zalo, khách hẹn mai trả lời']);
    });
  });

  // ═════════════════════════ CTV xem đơn ═════════════════════════
  describe('CTV xem đơn do mình giới thiệu', () => {
    it('chỉ thấy đơn của mình, khách chỉ hiện tên viết tắt, không có SĐT hay địa chỉ', async () => {
      const mine = fake.addAffiliate({ code: `it${rand(6)}` });
      const other = fake.addAffiliate({ code: `it${rand(6)}` });
      const userId = uuidv7();
      fake.userToAffiliate.set(userId, mine.id);
      const t = token('AFFILIATE', userId);

      const a = await place({ referralCode: mine.code });
      const b = await place({ referralCode: mine.code });
      const c = await place({ referralCode: other.code });
      const idB = (await dbOrder(b.body.data.code)).id;
      await advance(idB, ['confirm']);

      const list = await api('GET', '/me/orders?sort=placedAt', { token: t });
      expect(list.status).toBe(200);
      expect(list.body.data.map((o: any) => o.code)).toEqual([a.body.data.code, b.body.data.code]);
      expect(list.body.data[0].customer).toMatch(/^[A-ZĐ]\.[A-ZĐ]/); // tên viết tắt
      expect(JSON.stringify(list.body)).not.toMatch(/"(shipPhone|phone|shipping|addressLine|customerId|shipName)"|\+84/);
      expect((await api('GET', '/me/orders?filter[status]=CONFIRMED', { token: t })).body.data.map((o: any) => o.code)).toEqual([b.body.data.code]);

      expect((await api('GET', `/me/orders/${idB}`, { token: t })).body.data).toMatchObject({ code: b.body.data.code, items: [expect.any(Object)] });
      expect((await api('GET', `/me/orders/${(await dbOrder(c.body.data.code)).id}`, { token: t })).status).toBe(404); // đơn của CTV khác
    });

    it('khách hàng của CTV: gộp theo khách, bỏ đơn hủy, chỉ tên viết tắt và tỉnh; số liệu cho biểu đồ', async () => {
      const mine = fake.addAffiliate({ code: `it${rand(6)}` });
      const other = fake.addAffiliate({ code: `it${rand(6)}` });
      const userId = uuidv7();
      fake.userToAffiliate.set(userId, mine.id);
      const t = token('AFFILIATE', userId);

      const loyal = newPhone();
      await place({ referralCode: mine.code, phone: loyal });
      await place({ referralCode: mine.code, phone: loyal });
      await place({ referralCode: mine.code }); // khách đặt 1 lần
      const cancelled = await place({ referralCode: mine.code }); // khách chỉ có đơn hủy: không tính
      expect((await api('POST', `/orders/${(await dbOrder(cancelled.body.data.code)).id}/cancel`, { token: admin(), body: { reason: 'IT hủy' } })).status).toBe(200);
      await place({ referralCode: other.code }); // khách của CTV khác

      const list = await api('GET', '/me/customers?sort=-orders', { token: t });
      expect(list.status).toBe(200);
      expect(list.body.meta.pagination.total).toBe(2);
      expect(list.body.data.map((c: any) => c.orders)).toEqual([2, 1]);
      expect(list.body.data[0]).toMatchObject({ province: 'Thành phố Hà Nội', name: expect.stringMatching(/^[\p{Lu}\d](\.[\p{Lu}\d])+$/u) }); // tên viết tắt (tên test có thể có chữ số)
      expect(JSON.stringify(list.body)).not.toContain('IT Khách'); // không lộ tên đầy đủ
      expect(JSON.stringify(list.body)).not.toMatch(/customerId|shipPhone|phone|addressLine|ship_name|\+84/);
      expect((await api('GET', '/me/customers?sort=sai', { token: t })).status).toBe(400);

      const sum = await api('GET', '/me/customers/summary', { token: t });
      expect(sum.status).toBe(200);
      expect(sum.body.data.totals).toEqual({ customers: 2, returning: 1, oneTime: 1 });
      expect(sum.body.data.timeline).toHaveLength(30);
      expect(sum.body.data.timeline.at(-1).newCustomers).toBe(2); // cả hai khách đặt đơn đầu hôm nay
      expect(sum.body.data.byProvince).toEqual([{ province: 'Thành phố Hà Nội', customers: 2 }]);
      expect(sum.body.data.topCustomers.map((c: any) => c.orders)).toEqual([2, 1]);
      const months = await api('GET', '/me/customers/summary?interval=month', { token: t });
      expect(months.body.data.timeline).toHaveLength(12);
      expect(months.body.data.timeline.at(-1).newCustomers).toBe(2);
      expect((await api('GET', '/me/customers/summary?interval=year', { token: t })).status).toBe(400);
      expect((await api('GET', '/me/customers', { token: admin() })).status).toBe(403);
    });

    it('tài khoản chưa có hồ sơ CTV: 404; affiliate lỗi: 503', async () => {
      expect((await api('GET', '/me/orders', { token: token('AFFILIATE') })).status).toBe(404);
      fake.mode.affiliate = 'down';
      const r = await api('GET', '/me/orders', { token: token('AFFILIATE') });
      expect(r.status).toBe(503);
      expect(r.body.error.code).toBe('SERVICE_UNAVAILABLE');
    });
  });

  // ═════════════════════════ API nội bộ cho service customer ═════════════════════════
  describe('API nội bộ: doanh thu kỳ của team CTV', () => {
    const post = (body: object, key: string | null = INTERNAL_KEY) =>
      api('POST', '/internal/affiliates/team-revenue', { body, headers: key ? { 'x-internal-key': key } : {} });
    /** Đặt đơn rồi sửa thẳng trong DB: gắn team, trạng thái, ngày hoàn tất (giờ Việt Nam), giảm giá, tự mua. */
    async function teamOrder(affiliateId: string, price: number, o: { status?: 'COMPLETED' | 'DELIVERED' | 'RETURNED'; completedAt?: string; discount?: number; self?: boolean } = {}) {
      const r = await place({ items: [{ productId: product({ price }).id, quantity: 1 }] });
      expect(r.status).toBe(201);
      await prisma.order.update({
        where: { code: r.body.data.code },
        data: {
          affiliateId, attributionSource: AttributionSourceCodec.toCode('LINK'), status: OrderStatusCodec.toCode(o.status ?? 'COMPLETED'), isSelfPurchase: o.self ?? false,
          ...(o.discount ? { voucherCode: 'ITTEAM', discountAmount: BigInt(o.discount), totalAmount: { decrement: BigInt(o.discount) } } : {}),
          completedAt: o.completedAt ? new Date(o.completedAt) : null,
          receivedBy: o.completedAt ? ReceivedByCodec.toCode('ADMIN') : null, deliveredAt: new Date(o.completedAt ?? Date.now()), returnedAt: o.status === 'RETURNED' ? new Date() : null,
        },
      });
    }

    it('dữ liệu sai thì 400', async () => {
      const period = { key: 'k', affiliateId: uuidv7(), from: '2026-11-01', to: '2026-11-30' };
      expect((await post({ periods: [] })).status).toBe(400);
      expect((await post({ periods: [{ ...period, affiliateId: 'abc' }] })).status).toBe(400);
      expect((await post({ periods: [{ ...period, from: '2026-12-01', to: '2026-11-30' }] })).status).toBe(400);
    });

    it('chỉ tính đơn hoàn tất trong kỳ (giờ VN), không tự mua; doanh thu = tiền hàng sau giảm giá, không gồm ship', async () => {
      const team = uuidv7();
      const other = uuidv7();
      await teamOrder(team, 200_000, { completedAt: '2026-11-01T00:30:00+07:00' }); // đầu kỳ theo giờ VN (30/10 UTC)
      await teamOrder(team, 300_000, { completedAt: '2026-11-30T23:30:00+07:00', discount: 30_000 }); // cuối kỳ, có giảm giá
      await teamOrder(team, 400_000, { completedAt: '2026-10-31T23:59:00+07:00' }); // trước kỳ
      await teamOrder(team, 500_000, { completedAt: '2026-12-01T00:00:00+07:00' }); // sau kỳ
      await teamOrder(team, 600_000, { completedAt: '2026-11-10T10:00:00+07:00', self: true }); // tự mua
      await teamOrder(team, 700_000, { status: 'DELIVERED' }); // chưa hoàn tất
      await teamOrder(team, 800_000, { status: 'RETURNED', completedAt: '2026-11-15T10:00:00+07:00' }); // hoàn tất rồi trả hàng
      await teamOrder(other, 900_000, { completedAt: '2026-11-15T10:00:00+07:00' }); // team khác

      const r = await post({ periods: [
        { key: 'nov', affiliateId: team, from: '2026-11-01', to: '2026-11-30' },
        { key: 'q4', affiliateId: team, from: '2026-10-01', to: '2026-12-31' },
        { key: 'empty', affiliateId: uuidv7(), from: '2026-11-01', to: '2026-11-30' },
      ] });
      expect(r.status).toBe(200);
      const byKey = Object.fromEntries(r.body.data.results.map((x: any) => [x.key, x]));
      expect(byKey.nov).toEqual({ key: 'nov', orders: 2, revenue: 200_000 + 270_000 });
      expect(byKey.q4).toEqual({ key: 'q4', orders: 4, revenue: 200_000 + 270_000 + 400_000 + 500_000 });
      expect(byKey.empty).toEqual({ key: 'empty', orders: 0, revenue: 0 });
    });
  });

  describe('API nội bộ: thống kê đơn theo khách', () => {
    const post = (body: object, key: string | null = INTERNAL_KEY) =>
      api('POST', '/internal/customers/order-stats', { body, headers: key ? { 'x-internal-key': key } : {} });

    it('số đơn hợp lệ, tổng chi, đơn gần nhất; bỏ qua đơn hủy và trả hàng; khách chưa có đơn không xuất hiện', async () => {
      const t = admin();
      const phone = newPhone();
      const a = await place({ phone, items: [{ productId: product({ price: 100_000 }).id, quantity: 1 }] }); // 130.000 gồm ship
      const b = await place({ phone, items: [{ productId: product({ price: 600_000 }).id, quantity: 1 }] }); // 600.000 miễn ship
      const c = await place({ phone, items: [{ productId: product({ price: 50_000 }).id, quantity: 1 }] }); // sẽ hủy
      const customerId = fake.customers.get(toE164(phone))!;
      await api('POST', `/orders/${(await dbOrder(c.body.data.code)).id}/cancel`, { token: t, body: { reason: 'Khách hủy' } });

      const stranger = uuidv7();
      const r = await post({ customerIds: [customerId, stranger, customerId] });
      expect(r.status).toBe(200);
      expect(r.body.data.stats).toHaveLength(1);
      const lastPlaced = (await dbOrder(b.body.data.code)).placedAt;
      expect(r.body.data.stats[0]).toMatchObject({ customerId, validOrders: 2, totalSpent: 130_000 + 600_000 });
      expect(new Date(r.body.data.stats[0].lastOrderAt).getTime()).toBeLessThanOrEqual(lastPlaced.getTime());
      void a;

      expect((await post({ customerIds: [] })).status).toBe(400);
      expect((await post({ customerIds: ['abc'] })).status).toBe(400);
      expect((await post({ customerIds: Array.from({ length: 501 }, () => uuidv7()) })).status).toBe(400);
    });

    it('các đơn gần nhất của một khách (mới nhất trước), kể cả đơn đã hủy', async () => {
      const phone = newPhone();
      const first = await place({ phone });
      const second = await place({ phone });
      const customerId = fake.customers.get(toE164(phone))!;
      const r = await api('GET', `/internal/customers/${customerId}/orders?limit=5`, { headers: { 'x-internal-key': INTERNAL_KEY } });
      expect(r.status).toBe(200);
      expect(r.body.data.map((o: any) => o.code)).toEqual([second.body.data.code, first.body.data.code]);
      expect(r.body.data[0]).toMatchObject({ status: 'PLACED', totalAmount: expect.any(Number) });
      expect((await api('GET', `/internal/customers/${customerId}/orders?limit=0`, { headers: { 'x-internal-key': INTERNAL_KEY } })).status).toBe(400);
      expect((await api('GET', '/internal/customers/abc/orders', { headers: { 'x-internal-key': INTERNAL_KEY } })).status).toBe(400);
    });
  });

  describe('thư xác nhận đơn', () => {
    const mailer = () => app.get<MemoryMailer>(MAILER);
    const waitMail = async (to: string) => {
      for (let i = 0; i < 40; i++) { const m = mailer().to(to); if (m.length) return m; await new Promise((r) => setTimeout(r, 50)); }
      return [];
    };

    it('có email thì gửi thư xác nhận (mã đơn, tiền, link theo dõi); đơn không bị ảnh hưởng', async () => {
      const email = `khach-${rand(6)}@example.com`;
      const r = await place({ extra: { customer: { fullName: 'Khách Có Thư', phone: newPhone(), email, province: 'Thành phố Hà Nội', ward: 'Phường Cầu Giấy', addressLine: '12 Trần Thái Tông' } } });
      expect(r.status).toBe(201);
      const mails = await waitMail(email);
      expect(mails).toHaveLength(1);
      expect(mails[0].subject).toBe(`Phúc Vị Foods: đã nhận đơn ${r.body.data.code}`);
      expect(mails[0].text).toContain(`https://shop.example.vn/orders/${r.body.data.code}`);
      expect(mails[0].text).toContain('Khách Có Thư');
    });

    it('thiếu email thì không đặt được (400); gửi lặp cùng Idempotency-Key không gửi thư thứ hai', async () => {
      const noEmail = await place({ extra: { customer: { fullName: 'Khách Không Thư', phone: newPhone(), province: 'Thành phố Hà Nội', ward: 'Phường Cầu Giấy', addressLine: '12 Trần Thái Tông' } } });
      expect(noEmail.status).toBe(400);
      expect(noEmail.body.error.details).toContainEqual({ field: 'customer.email', messages: ['vui lòng nhập email'] });

      const email = `lap-${rand(6)}@example.com`;
      const key = `it-mail-${rand(8)}`;
      const body = (phone: string) => ({ items: [{ productId: product().id, quantity: 1 }], paymentMethod: 'COD', customer: { fullName: 'Khách Lặp', phone, email, province: 'Thành phố Hà Nội', ward: 'Phường Cầu Giấy', addressLine: '12 Trần Thái Tông' } });
      const phone = newPhone();
      const first = await api('POST', '/public/orders', { headers: { 'idempotency-key': key }, body: body(phone) });
      const again = await api('POST', '/public/orders', { headers: { 'idempotency-key': key }, body: body(phone) });
      expect(first.status).toBe(201);
      expect(again.status).toBe(200);
      await waitMail(email);
      await new Promise((r) => setTimeout(r, 300));
      expect(mailer().to(email)).toHaveLength(1);
    });

    it('admin đổi trạng thái thì báo khách qua thư; khách tự hủy thì không gửi thêm', async () => {
      const ta = token('ADMIN', uuidv7());
      const withEmail = async (email: string) => {
        const phone = newPhone();
        return { ...(await place({ phone, extra: { customer: { fullName: 'Khách Báo', phone, email, province: 'Thành phố Hà Nội', ward: 'Phường Cầu Giấy', addressLine: '12 Trần Thái Tông' } } })), phone };
      };
      const waitCount = async (to: string, n: number) => {
        for (let i = 0; i < 40 && mailer().to(to).length < n; i++) await new Promise((r) => setTimeout(r, 50));
        return mailer().to(to);
      };

      const email = `bao-${rand(6)}@example.com`;
      const r = await withEmail(email);
      const id = (await dbOrder(r.body.data.code)).id;
      expect((await api('POST', `/orders/${id}/confirm`, { token: ta })).status).toBe(200);
      const mails = await waitCount(email, 2);
      expect(mails.map((m) => m.subject)).toEqual([`Phúc Vị Foods: đã nhận đơn ${r.body.data.code}`, `Phúc Vị Foods: đơn ${r.body.data.code} đã được xác nhận`]);
      expect(mails[1].text).toContain(`https://shop.example.vn/orders/${r.body.data.code}`);

      const self = `tuhuy-${rand(6)}@example.com`;
      const s = await withEmail(self);
      await waitCount(self, 1);
      expect((await api('POST', `/my-orders/${s.body.data.code}/cancel`, { token: s.token, body: {} })).status).toBe(200);
      await new Promise((r) => setTimeout(r, 300));
      expect(mailer().to(self)).toHaveLength(1);
    });

    it('thư báo đi tới email nhập lúc đặt chính đơn đó, không theo email của đơn sau cùng SĐT', async () => {
      const ta = token('ADMIN', uuidv7());
      const phone = newPhone();
      const owner = `chu-${rand(6)}@example.com`;
      const other = `khac-${rand(6)}@example.com`;
      const customer = (email: string) => ({ customer: { fullName: 'Khách Gốc', phone, email, province: 'Thành phố Hà Nội', ward: 'Phường Cầu Giấy', addressLine: '12 Trần Thái Tông' } });
      const first = await place({ phone, extra: customer(owner) });
      expect((await dbOrder(first.body.data.code)).shipEmail).toBe(owner);
      await waitMail(owner);
      expect((await place({ phone, extra: customer(other) })).status).toBe(201);
      await waitMail(other);

      expect((await api('POST', `/orders/${(await dbOrder(first.body.data.code)).id}/confirm`, { token: ta })).status).toBe(200);
      for (let i = 0; i < 40 && mailer().to(owner).length < 2; i++) await new Promise((r) => setTimeout(r, 50));
      expect(mailer().to(owner).map((m) => m.subject)).toContain(`Phúc Vị Foods: đơn ${first.body.data.code} đã được xác nhận`);
      expect(mailer().to(other).map((m) => m.subject).join()).not.toContain(first.body.data.code);
    });
  });

  describe('đơn gắn với tài khoản khách', () => {
    it('đặt khi đã đăng nhập (CUSTOMER) thì đơn gắn userId; khách vãng lai, vai trò khác hoặc token hỏng vẫn đặt được nhưng không gắn', async () => {
      const userId = uuidv7();
      const mine = await place({ token: token('CUSTOMER', userId) });
      expect(mine.status).toBe(201);
      expect((await dbOrder(mine.body.data.code)).userId).toBe(userId);
      const guest = await place({ token: null });
      expect(guest.status).toBe(201);
      expect((await dbOrder(guest.body.data.code)).userId).toBeNull();
      const asAdmin = await place({ token: token('ADMIN') });
      expect((await dbOrder(asAdmin.body.data.code)).userId).toBeNull();
      const broken = await place({ token: 'khong.phai.token' });
      expect(broken.status).toBe(201);
      expect((await dbOrder(broken.body.data.code)).userId).toBeNull();
      // gửi lại cùng Idempotency-Key trả đúng đơn cũ
      const key = `it-key-${rand(8)}`;
      const first = await place({ token: token('CUSTOMER', userId), key });
      const again = await place({ token: token('CUSTOMER', userId), key });
      expect(again.body.data.code).toBe(first.body.data.code);
      expect(again.body.data.replayed).toBe(true);
    });

    it('/my-orders: chỉ thấy đơn của mình, phân trang, chi tiết có lịch sử; đơn người khác 404; cần vai trò CUSTOMER', async () => {
      const userId = uuidv7();
      const a = await place({ token: token('CUSTOMER', userId), payment: 'BANK_QR' });
      const b = await place({ token: token('CUSTOMER', userId) });
      await place({ token: token('CUSTOMER') }); // đơn của người khác
      await place(); // khách vãng lai

      const list = await api('GET', '/my-orders', { token: token('CUSTOMER', userId) });
      expect(list.status).toBe(200);
      expect(list.body.data.map((o: any) => o.code)).toEqual([b.body.data.code, a.body.data.code]); // mới nhất trước
      expect(list.body.meta.pagination.total).toBe(2);
      expect(list.body.data[0]).toMatchObject({ status: 'PLACED', totalAmount: expect.any(Number), items: expect.any(Array) });
      expect((await api('GET', '/my-orders?pageSize=1', { token: token('CUSTOMER', userId) })).body.data).toHaveLength(1);

      const detail = await api('GET', `/my-orders/${a.body.data.code}`, { token: token('CUSTOMER', userId) });
      expect(detail.status).toBe(200);
      expect(detail.body.data).toMatchObject({ code: a.body.data.code, paymentMethod: 'BANK_QR', items: expect.any(Array), history: expect.any(Array) });
      expect((await api('GET', `/my-orders/${a.body.data.code}`, { token: token('CUSTOMER') })).status).toBe(404); // của người khác
      expect((await api('GET', '/my-orders/PV-000000-ZZZZ', { token: token('CUSTOMER', userId) })).status).toBe(404);

      expect((await api('GET', '/my-orders')).status).toBe(401);
      expect((await api('GET', '/my-orders', { token: token('AFFILIATE') })).status).toBe(403);
      expect((await api('GET', '/my-orders', { token: token('ADMIN') })).status).toBe(403);
      expect((await api('GET', '/my-orders', { token: token('CUSTOMER') })).body.data).toEqual([]); // chưa có đơn
    });
  });

  describe('tổng quan và cấu hình (admin)', () => {
    it('cần ADMIN: không token 401, CTV 403', async () => {
      for (const path of ['/orders/stats', '/order-settings']) {
        expect((await api('GET', path)).status).toBe(401);
        expect((await api('GET', path, { token: token('AFFILIATE') })).status).toBe(403);
      }
      expect((await api('PATCH', '/order-settings/shipping.flat_fee', { token: token('AFFILIATE'), body: { value: 1 } })).status).toBe(403);
    });

    it('tổng quan: đơn mới đặt được tính vào hôm nay, theo trạng thái và biểu đồ 14 ngày; đơn hủy không tính doanh thu', async () => {
      const before = (await api('GET', '/orders/stats', { token: admin() })).body.data;
      const a = await place({ payment: 'BANK_QR' });
      const b = await place({ payment: 'COD' });
      const cancelled = await place({ payment: 'COD' });
      expect((await api('POST', `/my-orders/${cancelled.body.data.code}/cancel`, { token: cancelled.token, body: { reason: 'test tổng quan' } })).status).toBe(200);

      const after = (await api('GET', '/orders/stats', { token: admin() })).body.data;
      const valid = a.body.data.totalAmount + b.body.data.totalAmount;
      expect(after.today.orders - before.today.orders).toBe(2);
      expect(after.today.revenue - before.today.revenue).toBe(valid);
      expect(after.last7Days.orders).toBeGreaterThanOrEqual(after.today.orders);
      expect(after.last30Days.revenue).toBeGreaterThanOrEqual(after.last7Days.revenue);
      expect(after.byStatus.PLACED - before.byStatus.PLACED).toBe(2);
      expect(after.byStatus.CANCELLED - before.byStatus.CANCELLED).toBe(1);
      expect(after.awaitingPayment - before.awaitingPayment).toBe(1);
      expect(Object.keys(after.byStatus).sort()).toEqual(['CANCELLED', 'COMPLETED', 'CONFIRMED', 'DELIVERED', 'PLACED', 'RETURNED', 'SHIPPING']);
      // biểu đồ: đủ 14 ngày liên tiếp, ngày cuối là hôm nay (giờ VN), tổng khớp với cửa sổ 14 ngày
      expect(after.daily).toHaveLength(14);
      const dates = after.daily.map((d: { date: string }) => d.date);
      expect([...dates].sort()).toEqual(dates);
      expect(new Set(dates).size).toBe(14);
      expect(after.daily[13].revenue - (before.daily[13]?.revenue ?? 0)).toBeGreaterThanOrEqual(valid);
    });

    it('báo cáo theo khoảng ngày: cần ADMIN, kiểm tra tham số, số liệu khớp đơn vừa đặt', async () => {
      const today = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
      const report = (from: string, to: string, token = admin()) => api('GET', `/orders/report?from=${from}&to=${to}`, { token });
      expect((await api('GET', `/orders/report?from=${today}&to=${today}`)).status).toBe(401);
      expect((await report(today, today, token('AFFILIATE'))).status).toBe(403);
      for (const [f, t] of [['2026-02-30', today], ['abc', today], [today, '2026-13-01'], ['2026-06-02', '2026-06-01'], ['2024-01-01', '2026-01-01'], ['', '']]) {
        expect((await report(f, t)).status, `${f}..${t}`).toBe(400);
      }
      expect((await api('GET', '/orders/report', { token: admin() })).status).toBe(400);

      const before = (await report(today, today)).body.data;
      const a = await place({ payment: 'BANK_QR' });
      const b = await place({ payment: 'COD' });
      const cancelled = await place({ payment: 'COD' });
      expect((await api('POST', `/my-orders/${cancelled.body.data.code}/cancel`, { token: cancelled.token, body: { reason: 'test báo cáo' } })).status).toBe(200);
      const after = (await report(today, today)).body.data;

      const valid = a.body.data.totalAmount + b.body.data.totalAmount;
      expect(after.range).toEqual({ from: today, to: today, days: 1 });
      expect(after.totals.orders - before.totals.orders).toBe(2);
      expect(after.totals.revenue - before.totals.revenue).toBe(valid);
      expect(after.byStatus.PLACED - before.byStatus.PLACED).toBe(2);
      expect(after.byStatus.CANCELLED - before.byStatus.CANCELLED).toBe(1);
      expect(after.daily).toEqual([{ date: today, orders: after.totals.orders, revenue: after.totals.revenue }]);
      expect(after.totals.averageOrderValue).toBe(Math.round(after.totals.revenue / after.totals.orders));
      const methods = Object.fromEntries(after.byPayment.map((m: any) => [m.method, m]));
      expect(methods.BANK_QR.orders).toBeGreaterThanOrEqual(1);
      expect(methods.COD.orders).toBeGreaterThanOrEqual(1);
      expect(after.topProducts.length).toBeGreaterThan(0);
      expect(after.topProducts.length).toBeLessThanOrEqual(10);
      expect(after.topProducts[0]).toMatchObject({ productId: expect.any(String), name: expect.any(String), quantity: expect.any(Number), revenue: expect.any(Number) });

      // khoảng nhiều ngày: đủ ngày liên tiếp, tổng ngày khớp tổng khoảng; khoảng trong quá khứ không có đơn mới
      const week = (await report('2026-01-01', '2026-01-10')).body.data;
      expect(week.daily).toHaveLength(10);
      expect(week.daily.reduce((n: number, d: any) => n + d.revenue, 0)).toBe(week.totals.revenue);
      const long = (await report('2025-01-01', '2025-12-31')).body.data; // 365 ngày: vẫn trong giới hạn 366
      expect(long.daily).toHaveLength(365);
    });

    it('cấu hình: liệt kê đủ khóa sửa được, đổi phí ship có hiệu lực ngay và ghi người sửa', async () => {
      const list = (await api('GET', '/order-settings', { token: admin() })).body.data as Array<{ key: string; kind: string }>;
      expect(list.map((x) => x.key).sort()).toEqual(['payment.bank_account_holder', 'payment.bank_account_no', 'payment.bank_name', 'payment.bank_transfer_enabled', 'payment.hold_minutes', 'shipping.flat_fee', 'shipping.free_threshold']);
      const original = (await api('GET', '/order-settings', { token: admin() })).body.data.find((x: { key: string }) => x.key === 'shipping.flat_fee').value;
      const adminId = uuidv7();
      const r = await api('PATCH', '/order-settings/shipping.flat_fee', { token: token('ADMIN', adminId), body: { value: 45_000 } });
      expect(r.status).toBe(200);
      expect(r.body.data).toMatchObject({ key: 'shipping.flat_fee', value: 45_000, updatedBy: adminId });
      const order = await place({ items: [{ productId: product({ price: 10_000 }).id, quantity: 1 }] });
      expect(order.body.data.shippingFee).toBe(45_000);
      await api('PATCH', '/order-settings/shipping.flat_fee', { token: admin(), body: { value: original ?? 30_000 } });
    });

    it('cấu hình: từ chối khóa lạ (404), sai kiểu hoặc ngoài giới hạn (400), số tài khoản sai định dạng', async () => {
      expect((await api('PATCH', '/order-settings/khong.co', { token: admin(), body: { value: 1 } })).status).toBe(404);
      for (const [key, value] of [['shipping.flat_fee', -1], ['shipping.flat_fee', 1.5], ['shipping.flat_fee', 'abc'], ['payment.hold_minutes', 0], ['payment.bank_name', 123], ['payment.bank_name', '   '], ['payment.bank_account_no', 'abc123']] as const) {
        const r = await api('PATCH', `/order-settings/${key}`, { token: admin(), body: { value } });
        expect(r.status, `${key}=${JSON.stringify(value)}`).toBe(400);
      }
      expect((await api('PATCH', '/order-settings/shipping.flat_fee', { token: admin(), body: {} })).status).toBe(400);
    });

    it('tắt chuyển khoản: khách chỉ chọn được COD (đơn chuyển khoản bị từ chối, giao diện được báo tắt); bật lại thì dùng được', async () => {
      const toggle = (value: unknown) => api('PATCH', '/order-settings/payment.bank_transfer_enabled', { token: admin(), body: { value } });
      expect((await toggle('true')).status).toBe(400); // phải là true/false, không phải chuỗi
      expect((await toggle(false)).body.data).toMatchObject({ key: 'payment.bank_transfer_enabled', kind: 'bool', value: false });
      try {
        expect((await api('GET', '/public/payments/options')).body.data.bankTransfer).toBe(false);
        const r = await place({ payment: 'BANK_QR' });
        expect(r.status).toBe(422);
        expect(r.body.error.message).toContain('thanh toán khi nhận hàng');
        expect((await place()).status).toBe(201); // COD vẫn đặt được
      } finally {
        expect((await toggle(true)).body.data.value).toBe(true);
      }
      expect((await api('GET', '/public/payments/options')).body.data.bankTransfer).toBe(true);
      expect((await place({ payment: 'BANK_QR' })).status).toBe(201);
    });

    it('cấu hình tài khoản nhận tiền: lưu có cắt khoảng trắng, hướng dẫn chuyển khoản dùng ngay', async () => {
      const keep = (await api('GET', '/order-settings', { token: admin() })).body.data as Array<{ key: string; value: string | null }>;
      const prev = (k: string) => keep.find((x) => x.key === k)?.value ?? null;
      const set = (key: string, value: string) => api('PATCH', `/order-settings/${key}`, { token: admin(), body: { value } });
      expect((await set('payment.bank_name', '  Techcombank  ')).body.data.value).toBe('Techcombank');
      await set('payment.bank_account_no', '19031234567890');
      await set('payment.bank_account_holder', 'CONG TY TEST');
      const o = await place({ payment: 'BANK_QR' });
      expect(o.body.data.transferInstructions).toMatchObject({ bankName: 'Techcombank', accountNo: '19031234567890', accountHolder: 'CONG TY TEST' });
      for (const k of ['payment.bank_name', 'payment.bank_account_no', 'payment.bank_account_holder']) if (prev(k)) await set(k, prev(k) as string);
    });
  });

  it('trạng thái lưu dạng số trong DB, API trả tên chuỗi', async () => {
    const r = await place({ payment: 'BANK_QR' });
    const raw = await prisma.$queryRawUnsafe<Array<{ status: number; payment_method: number; payment_status: number }>>(
      `SELECT status, payment_method, payment_status FROM orders WHERE code = ?`, r.body.data.code,
    );
    expect(raw[0]).toEqual({ status: OrderStatusCodec.toCode('PLACED'), payment_method: 2, payment_status: PaymentStatusCodec.toCode('UNPAID') });
    expect(r.body.data).toMatchObject({ status: 'PLACED', paymentMethod: 'BANK_QR', paymentStatus: 'UNPAID' });
  });
  // ═════════════════════════ Thanh toán VNPay ═════════════════════════
  describe('thanh toán VNPay', () => {
    /** Dữ liệu VNPay gửi về (trang kết quả hoặc IPN), đã ký như VNPay làm. */
    const vnpQuery = (code: string, totalAmount: number, over: Record<string, string> = {}, secret = VNPAY_SECRET) => {
      const p: Record<string, string> = {
        vnp_TmnCode: 'ITTMN001', vnp_Amount: String(totalAmount * 100), vnp_BankCode: 'NCB', vnp_TxnRef: code, vnp_TransactionNo: '14012345',
        vnp_ResponseCode: '00', vnp_TransactionStatus: '00', vnp_PayDate: '20261127090000', ...over,
      };
      const q = new URLSearchParams({ ...p, vnp_SecureHash: hmacSha512(secret, signingString(p)) });
      return `?${q.toString()}`;
    };
    const placeVnpay = async () => {
      const r = await place({ payment: 'VNPAY', items: [{ productId: product({ price: 200_000 }).id, quantity: 1 }] });
      expect(r.status).toBe(201);
      const o = await dbOrder(r.body.data.code);
      return { r, o, total: Number(o.totalAmount) };
    };
    const payStatus = async (code: string) => PaymentStatusCodec.toName((await dbOrder(code)).paymentStatus);

    it('đặt hàng: đơn chờ thanh toán có hạn, kèm link VNPay đã ký đúng mã đơn và số tiền', async () => {
      const { r, o, total } = await placeVnpay();
      expect(r.body.data).toMatchObject({ paymentMethod: 'VNPAY', paymentStatus: 'UNPAID', onlinePayment: { provider: 'VNPAY' } });
      expect(r.body.data.transferInstructions).toBeUndefined();
      expect(o.paymentDueAt!.getTime() - o.placedAt.getTime()).toBe(24 * 60 * 60_000);
      const url = new URL(r.body.data.paymentUrl);
      const p = Object.fromEntries(url.searchParams.entries());
      expect(`${url.origin}${url.pathname}`).toBe('https://sandbox.vnpayment.vn/paymentv2/vpcpay.html');
      expect(p).toMatchObject({ vnp_TmnCode: 'ITTMN001', vnp_TxnRef: o.code, vnp_Amount: String(total * 100), vnp_ReturnUrl: 'https://shop.example.vn/checkout/vnpay' });
      expect(verifySignature(p, VNPAY_SECRET)).toBe(true);
      // COD và chuyển khoản không có link thanh toán online
      expect((await place()).body.data.paymentUrl).toBeUndefined();
    });

    it('khách bấm lại (cùng Idempotency-Key) vẫn nhận lại đúng đơn và link', async () => {
      const key = `it-vnp-${rand(8)}`;
      const items = [{ productId: product().id, quantity: 1 }];
      const a = await place({ payment: 'VNPAY', items, key, phone: newPhone() });
      const b = await place({ payment: 'VNPAY', items, key, phone: a.phone });
      expect(b.status).toBe(200);
      expect(b.body.data.replayed).toBe(true);
      expect(b.body.data.code).toBe(a.body.data.code);
      expect(b.body.data.paymentUrl).toBeTruthy();
    });

    it('trang kết quả: chữ ký đúng và thành công thì ghi nhận đã thanh toán, lịch sử do HỆ THỐNG; gọi lặp không ghi lại', async () => {
      const { o, total } = await placeVnpay();
      const ok = await api('GET', `/public/payments/vnpay/return${vnpQuery(o.code, total)}`);
      expect(ok.status).toBe(200);
      expect(ok.body.data).toMatchObject({ success: true, valid: true, orderCode: o.code });
      expect(await payStatus(o.code)).toBe('PAID');
      const hist = (await dbOrder(o.code)).history!.filter((h) => h.note?.includes('VNPay'));
      expect(hist).toHaveLength(1);
      expect(hist[0]).toMatchObject({ actorType: 1 }); // SYSTEM
      expect(hist[0].note).toContain('14012345');

      const again = await api('GET', `/public/payments/vnpay/return${vnpQuery(o.code, total)}`);
      expect(again.body.data).toMatchObject({ success: true, valid: true });
      expect((await dbOrder(o.code)).history!.filter((h) => h.note?.includes('VNPay'))).toHaveLength(1);
    });

    it('IPN: trả mã theo tài liệu VNPay (00 thành công, 02 đã xác nhận, 97 sai chữ ký, 04 sai số tiền, 01 không có đơn)', async () => {
      const { o, total } = await placeVnpay();
      const ipn = (q: string) => api('GET', `/public/payments/vnpay/ipn${q}`);
      expect((await ipn(vnpQuery(o.code, total, {}, 'khoa-sai-khoa-sai-khoa-sai-1'))).body).toEqual({ RspCode: '97', Message: 'Invalid signature' });
      expect(await payStatus(o.code)).toBe('UNPAID');
      expect((await ipn(vnpQuery(o.code, total + 1))).body.RspCode).toBe('04');
      expect((await ipn(vnpQuery('PV-000000-ZZZZ', total))).body.RspCode).toBe('01');
      expect(await payStatus(o.code)).toBe('UNPAID');
      expect((await ipn(vnpQuery(o.code, total))).body).toEqual({ RspCode: '00', Message: 'Confirm Success' });
      expect(await payStatus(o.code)).toBe('PAID');
      expect((await ipn(vnpQuery(o.code, total))).body).toEqual({ RspCode: '02', Message: 'Order already confirmed' });
      expect((await ipn('')).body.RspCode).toBe('97'); // không có dữ liệu
    });

    it('chữ ký sai hoặc sửa số tiền ở trang kết quả: không ghi nhận, báo không hợp lệ', async () => {
      const { o, total } = await placeVnpay();
      const forged = await api('GET', `/public/payments/vnpay/return${vnpQuery(o.code, total, {}, 'khoa-sai-khoa-sai-khoa-sai-1')}`);
      expect(forged.body.data).toMatchObject({ success: false, valid: false });
      const cheap = await api('GET', `/public/payments/vnpay/return${vnpQuery(o.code, 1)}`); // ký đúng nhưng số tiền không khớp đơn
      expect(cheap.body.data).toMatchObject({ success: false });
      expect(await payStatus(o.code)).toBe('UNPAID');
    });

    it('khách hủy hoặc thanh toán lỗi: đơn vẫn chờ thanh toán, thông báo rõ lý do', async () => {
      const { o, total } = await placeVnpay();
      const res = await api('GET', `/public/payments/vnpay/return${vnpQuery(o.code, total, { vnp_ResponseCode: '24', vnp_TransactionStatus: '02' })}`);
      expect(res.body.data).toMatchObject({ success: false, valid: true, orderCode: o.code });
      expect(res.body.data.message).toContain('hủy');
      expect(await payStatus(o.code)).toBe('UNPAID');
      const ipn = await api('GET', `/public/payments/vnpay/ipn${vnpQuery(o.code, total, { vnp_ResponseCode: '24', vnp_TransactionStatus: '02' })}`);
      expect(ipn.body.RspCode).toBe('00');
      expect(await payStatus(o.code)).toBe('UNPAID');
    });

    it('chưa thanh toán thì không giao hàng được; thanh toán xong thì giao bình thường', async () => {
      const { o, total } = await placeVnpay();
      await advance(o.id, ['confirm']);
      const blocked = await api('POST', `/orders/${o.id}/ship`, { token: admin() });
      expect(blocked.status).toBe(422);
      expect(blocked.body.error.message).toContain('chưa được xác nhận đã thanh toán');
      await api('GET', `/public/payments/vnpay/return${vnpQuery(o.code, total)}`);
      await advance(o.id, ['ship']);
      expect(OrderStatusCodec.toName((await dbOrder(o.code)).status)).toBe('SHIPPING');
    });

    it('quá hạn chưa thanh toán: tự hủy như chuyển khoản; đã thanh toán thì không hủy', async () => {
      const expiry = app.get(OrderExpiryService);
      const a = await placeVnpay();
      const b = await placeVnpay();
      await api('GET', `/public/payments/vnpay/return${vnpQuery(b.o.code, b.total)}`);
      for (const x of [a, b]) await prisma.order.update({ where: { id: x.o.id }, data: { paymentDueAt: new Date(Date.now() - 5 * 60_000) } });
      await expiry.runOnce();
      expect(OrderStatusCodec.toName((await dbOrder(a.o.code)).status)).toBe('CANCELLED');
      expect(OrderStatusCodec.toName((await dbOrder(b.o.code)).status)).toBe('PLACED');
    });

    it('khách trả tiền sau khi đơn đã hủy: ghi nhận PAID kèm ghi chú cần hoàn tiền, admin hoàn tiền được', async () => {
      const { r, o, total } = await placeVnpay();
      expect((await api('POST', `/my-orders/${o.code}/cancel`, { token: r.token, body: {} })).status).toBe(200);
      await api('GET', `/public/payments/vnpay/return${vnpQuery(o.code, total)}`);
      const after = await dbOrder(o.code);
      expect(PaymentStatusCodec.toName(after.paymentStatus)).toBe('PAID');
      expect(after.history!.some((h) => h.note?.includes('cần hoàn tiền'))).toBe(true);
      expect((await api('POST', `/orders/${o.id}/payment`, { token: admin(), body: { status: 'REFUNDED' } })).status).toBe(200);
    });

    it('thanh toán lại: chỉ chủ đơn, chỉ khi còn chờ thanh toán và còn hạn', async () => {
      const { r, o, total } = await placeVnpay();
      const tk = r.token;
      expect((await api('POST', `/my-orders/${o.code}/pay-url`, { token: token('CUSTOMER') })).status).toBe(404); // đơn của người khác
      const ok = await api('POST', `/my-orders/${o.code}/pay-url`, { token: tk });
      expect(ok.status).toBe(200);
      expect(verifySignature(Object.fromEntries(new URL(ok.body.data.url).searchParams.entries()), VNPAY_SECRET)).toBe(true);
      // tra cứu cho thấy đơn đang chờ thanh toán online
      expect((await api('GET', `/my-orders/${o.code}`, { token: tk })).body.data.onlinePayment).toMatchObject({ provider: 'VNPAY' });
      // quá hạn
      await prisma.order.update({ where: { id: o.id }, data: { paymentDueAt: new Date(Date.now() - 60_000) } });
      expect((await api('POST', `/my-orders/${o.code}/pay-url`, { token: tk })).status).toBe(422);
      await prisma.order.update({ where: { id: o.id }, data: { paymentDueAt: new Date(Date.now() + 3_600_000) } });
      // đã thanh toán
      await api('GET', `/public/payments/vnpay/return${vnpQuery(o.code, total)}`);
      expect((await api('POST', `/my-orders/${o.code}/pay-url`, { token: tk })).status).toBe(422);
      expect((await api('GET', `/my-orders/${o.code}`, { token: tk })).body.data.onlinePayment).toBeUndefined();
      // đơn COD không có link
      const cod = await place();
      expect((await api('POST', `/my-orders/${cod.body.data.code}/pay-url`, { token: cod.token })).status).toBe(422);
    });

    it('tùy chọn thanh toán cho giao diện: VNPay đang bật', async () => {
      expect((await api('GET', '/public/payments/options')).body.data).toEqual({ vnpay: true, bankTransfer: true, autoBankConfirm: true });
    });
  });

  // ═════════════════════════ Mã giảm giá ═════════════════════════
  describe('mã giảm giá', () => {
    const cleanup = async () => { await prisma.$executeRawUnsafe(`DELETE FROM vouchers WHERE code LIKE 'ITV%'`); };
    const mkCode = () => `ITV${rand(6).toUpperCase()}`;
    const mk = (over: Record<string, unknown> = {}) => ({ code: mkCode(), discountType: 'PERCENT', discountValue: 10, ...over });
    const create = async (over: Record<string, unknown> = {}) => {
      const r = await api('POST', '/vouchers', { token: admin(), body: mk(over) });
      expect(r.status).toBe(201);
      return r.body.data as { id: string; code: string };
    };
    const used = async (code: string) => (await prisma.voucher.findUniqueOrThrow({ where: { code } })).usedCount;
    const item = (price = 200_000) => [{ productId: product({ price }).id, quantity: 1 }];

    it('admin tạo, sửa, xóa; mã tự đổi sang in hoa; trùng mã bị từ chối', async () => {
      await cleanup();
      const t = admin();
      const code = mkCode();
      const c = await api('POST', '/vouchers', { token: t, body: { code: code.toLowerCase(), discountType: 'FIXED', discountValue: 30_000, minSubtotal: 100_000, usageLimit: 5, description: 'Giảm 30k' } });
      expect(c.status).toBe(201);
      expect(c.body.data).toMatchObject({ code, discountType: 'FIXED', discountValue: 30_000, minSubtotal: 100_000, usageLimit: 5, usedCount: 0, isActive: true, maxDiscount: null });
      expect((await api('POST', '/vouchers', { token: t, body: mk({ code }) })).status).toBe(409);
      const u = await api('PATCH', `/vouchers/${c.body.data.id}`, { token: t, body: { discountValue: 40_000, isActive: false, usageLimit: null } });
      expect(u.body.data).toMatchObject({ discountValue: 40_000, isActive: false, usageLimit: null, code });
      expect((await api('GET', '/vouchers', { token: t })).body.data.some((v: any) => v.code === code)).toBe(true);
      expect((await api('DELETE', `/vouchers/${c.body.data.id}`, { token: t })).status).toBe(200);
      expect((await api('GET', `/vouchers/${c.body.data.id}`, { token: t })).status).toBe(404);
      await cleanup();
    });

    it('chặn: không đăng nhập, không phải ADMIN, dữ liệu sai', async () => {
      expect((await api('POST', '/vouchers', { body: mk() })).status).toBe(401);
      expect((await api('GET', '/vouchers', { token: token('CUSTOMER') })).status).toBe(403);
      const t = admin();
      const bad: Array<Record<string, unknown>> = [
        { code: 'ab' }, { code: 'có dấu' }, { code: 'A'.repeat(33) }, { discountType: 'GIFT' }, { discountValue: 0 }, { discountValue: 101 }, { discountValue: 1.5 },
        { maxDiscount: 0 }, { minSubtotal: -1 }, { usageLimit: 0 }, { startsAt: 'hôm qua' }, { startsAt: '2026-12-02T00:00:00Z', endsAt: '2026-12-01T00:00:00Z' },
      ];
      for (const patch of bad) expect((await api('POST', '/vouchers', { token: t, body: mk(patch) })).status, JSON.stringify(patch)).toBe(400);
      // % tối đa 100 nhưng FIXED thì số tiền lớn được
      expect((await api('POST', '/vouchers', { token: t, body: mk({ discountType: 'FIXED', discountValue: 500_000 }) })).status).toBe(201);
      await cleanup();
    });

    it('khách kiểm tra mã: đúng thì thấy số tiền giảm; sai, hết hạn, chưa đủ tối thiểu thì báo lý do', async () => {
      await cleanup();
      const ok = await create({ discountValue: 10, maxDiscount: 15_000, minSubtotal: 100_000 });
      const check = (code: string, subtotal: number) => api('POST', '/public/vouchers/check', { body: { code, subtotal } });
      const good = await check(ok.code.toLowerCase(), 200_000);
      expect(good.status).toBe(200);
      expect(good.body.data).toMatchObject({ code: ok.code, discountAmount: 15_000 }); // 10% = 20k nhưng trần 15k
      expect((await check(ok.code, 50_000)).status).toBe(422);
      expect((await check('ITVKHONGCO', 200_000)).status).toBe(422);
      const past = await create({ startsAt: '2020-01-01T00:00:00Z', endsAt: '2020-02-01T00:00:00Z' });
      const expired = await check(past.code, 200_000);
      expect(expired.status).toBe(422);
      expect(JSON.stringify(expired.body)).toContain('hết hạn');
      const off = await create({ isActive: false });
      expect((await check(off.code, 200_000)).status).toBe(422);
      expect((await api('POST', '/public/vouchers/check', { body: { code: '', subtotal: 1 } })).status).toBe(400);
      await cleanup();
    });

    it('đặt hàng với mã: tổng = tạm tính - giảm + ship, ghi vào đơn, tăng lượt dùng, sự kiện mang số tiền giảm', async () => {
      await cleanup();
      const v = await create({ discountValue: 10 });
      const r = await place({ items: item(200_000), extra: { voucherCode: v.code.toLowerCase() } });
      expect(r.status).toBe(201);
      expect(r.body.data).toMatchObject({ voucherCode: v.code, discountAmount: 20_000, subtotalAmount: 200_000 });
      expect(Number(r.body.data.totalAmount)).toBe(200_000 - 20_000 + Number(r.body.data.shippingFee));
      const o = await dbOrder(r.body.data.code);
      expect(o.voucherCode).toBe(v.code);
      expect(Number(o.discountAmount)).toBe(20_000);
      expect(await used(v.code)).toBe(1);
      const ev = (await outbox(o.id)).find((e) => e.event_type === 'ordering.order.placed')!;
      expect(ev.payload).toMatchObject({ subtotalAmount: 200_000, discountAmount: 20_000 });
      // khách tra cứu và admin đều thấy số tiền giảm
      const track = await api('GET', `/my-orders/${o.code}`, { token: r.token });
      expect(track.body.data).toMatchObject({ voucherCode: v.code, discountAmount: 20_000 });
      expect((await api('GET', `/orders/${o.id}`, { token: admin() })).body.data).toMatchObject({ voucherCode: v.code, discountAmount: 20_000 });
      await cleanup();
    });

    it('đơn VNPay: số tiền thanh toán là tổng sau giảm', async () => {
      await cleanup();
      const v = await create({ discountType: 'FIXED', discountValue: 50_000 });
      const r = await place({ payment: 'VNPAY', items: item(200_000), extra: { voucherCode: v.code } });
      expect(r.status).toBe(201);
      const total = Number(r.body.data.totalAmount);
      expect(new URL(r.body.data.paymentUrl).searchParams.get('vnp_Amount')).toBe(String(total * 100));
      expect(total).toBe(150_000 + Number(r.body.data.shippingFee));
      await cleanup();
    });

    it('mã sai hoặc không dùng được: đơn không tạo, lượt dùng không đổi', async () => {
      await cleanup();
      const v = await create({ minSubtotal: 500_000 });
      const phone = newPhone();
      const bad = await place({ items: item(200_000), phone, extra: { voucherCode: v.code } });
      expect(bad.status).toBe(422);
      expect(JSON.stringify(bad.body)).toContain('Đơn hàng cần từ');
      expect((await place({ items: item(200_000), phone, extra: { voucherCode: 'ITVKHONGCO' } })).status).toBe(422);
      expect(await orderCount(phone)).toBe(0);
      expect(await used(v.code)).toBe(0);
      await cleanup();
    });

    it('giới hạn lượt: hai đơn đặt cùng lúc chỉ một đơn được dùng mã cuối cùng', async () => {
      await cleanup();
      const v = await create({ usageLimit: 1 });
      const [a, b] = await Promise.all([
        place({ items: item(), extra: { voucherCode: v.code } }),
        place({ items: item(), extra: { voucherCode: v.code } }),
      ]);
      expect([a.status, b.status].sort()).toEqual([201, 422]);
      expect(await used(v.code)).toBe(1);
      await cleanup();
    });

    it('đơn bị hủy (khách hủy hoặc quá hạn thanh toán) trả lại lượt dùng', async () => {
      await cleanup();
      const v = await create({ usageLimit: 2 });
      const a = await place({ items: item(), extra: { voucherCode: v.code } });
      expect(await used(v.code)).toBe(1);
      expect((await api('POST', `/my-orders/${a.body.data.code}/cancel`, { token: a.token, body: {} })).status).toBe(200);
      expect(await used(v.code)).toBe(0);
      // hủy lần nữa (đã hủy) không làm lượt dùng âm
      await api('POST', `/my-orders/${a.body.data.code}/cancel`, { token: a.token, body: {} });
      expect(await used(v.code)).toBe(0);
      // quá hạn thanh toán
      const b = await place({ payment: 'BANK_QR', items: item(), extra: { voucherCode: v.code } });
      expect(await used(v.code)).toBe(1);
      await prisma.order.update({ where: { code: b.body.data.code }, data: { paymentDueAt: new Date(Date.now() - 60_000) } });
      await app.get(OrderExpiryService).runOnce();
      expect(await used(v.code)).toBe(0);
      await cleanup();
    });

    it('không dùng mã thì như cũ: giảm 0 và không có mã', async () => {
      const r = await place({ items: item(150_000) });
      expect(r.body.data).toMatchObject({ voucherCode: null, discountAmount: 0 });
      expect(Number(r.body.data.totalAmount)).toBe(150_000 + Number(r.body.data.shippingFee));
    });
  });
  // ═════════════════════════ Chuyển khoản tự động qua SePay ═════════════════════════
  describe('xác nhận chuyển khoản qua SePay', () => {
    let nextId = 9_000_000_000 + Math.floor(Math.random() * 1_000_000_000);
    /** Giao dịch như SePay gửi. Nội dung có "ITSEPAY" để dọn sau test. */
    const txn = (content: string, amount: number, over: Record<string, unknown> = {}) => ({
      id: nextId++, gateway: 'Vietcombank', transactionDate: '2026-12-03 14:02:37', accountNumber: '0011000000000', code: null,
      content: `ITSEPAY ${content}`, transferType: 'in', transferAmount: amount, accumulated: 0, subAccount: null, referenceCode: 'FT26337', description: '', ...over,
    });
    const hook = (body: unknown, key: string | null = SEPAY_KEY) => api('POST', '/public/payments/sepay', { body, headers: key === null ? {} : { authorization: `Apikey ${key}` } });
    const placeQr = async (price = 200_000) => {
      const r = await place({ payment: 'BANK_QR', items: [{ productId: product({ price }).id, quantity: 1 }] });
      expect(r.status).toBe(201);
      const o = await dbOrder(r.body.data.code);
      return { code: o.code, id: o.id, total: Number(o.totalAmount) };
    };
    const payStatus = async (code: string) => PaymentStatusCodec.toName((await dbOrder(code)).paymentStatus);
    const saved = async (sepayId: number) => prisma.bankTransaction.findUnique({ where: { sepayId: BigInt(sepayId) } });

    it('đủ tiền, mã đơn trong nội dung (ngân hàng bỏ dấu gạch): tự ghi nhận đã thanh toán, có lịch sử, lưu giao dịch', async () => {
      const o = await placeQr();
      const body = txn(`MBVCB.123 ${o.code.replace(/-/g, '')} CHUYEN TIEN`, o.total);
      const r = await hook(body);
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ success: true, data: { result: 'MATCHED', orderCode: o.code } });
      expect(await payStatus(o.code)).toBe('PAID');
      const t = await saved(body.id);
      expect(t).toMatchObject({ orderId: o.id, orderCode: o.code, amount: BigInt(o.total), result: 1 });
      expect(t!.transactionAt.toISOString()).toBe('2026-12-03T07:02:37.000Z');
      const history = await prisma.orderStatusHistory.findMany({ where: { orderId: o.id }, orderBy: { createdAt: 'asc' } });
      expect(history.at(-1)!.note).toContain('SePay');
      // SePay gửi lại cùng giao dịch: vẫn 200, không ghi thêm
      const again = await hook(body);
      expect(again.status).toBe(200);
      expect(again.body.data.result).toBe('DUPLICATE');
      expect(await prisma.bankTransaction.count({ where: { sepayId: BigInt(body.id) } })).toBe(1);
    });

    it('chuyển thiếu, không có mã đơn, mã đơn không tồn tại: không đổi đơn, lưu để admin xử lý', async () => {
      const o = await placeQr();
      const short = txn(o.code, o.total - 1000);
      expect((await hook(short)).body.data.result).toBe('AMOUNT_MISMATCH');
      expect(await payStatus(o.code)).toBe('UNPAID');
      expect((await hook(txn('chuyen tien an trua', 50_000))).body.data.result).toBe('NO_ORDER');
      expect((await hook(txn('PV-991231-ZZZZ', 50_000))).body.data).toMatchObject({ result: 'NO_ORDER', orderCode: 'PV-991231-ZZZZ' });
      // Admin lọc danh sách cần xử lý
      const list = await api('GET', '/bank-transactions?result=NO_ORDER,AMOUNT_MISMATCH,NOT_PAYABLE&pageSize=50', { token: admin() });
      expect(list.status).toBe(200);
      expect(list.body.data.map((x: any) => x.sepayId)).toContain(short.id);
      expect(list.body.data.every((x: any) => x.result !== 'MATCHED')).toBe(true);
      expect((await api('GET', '/bank-transactions?result=SAI', { token: admin() })).status).toBe(400);
    });

    it('đơn đã thanh toán, COD, tiền ra hoặc khác tài khoản nhận: không ghi nhận', async () => {
      const o = await placeQr();
      expect((await hook(txn(o.code, o.total))).body.data.result).toBe('MATCHED');
      expect((await hook(txn(o.code, o.total))).body.data.result).toBe('NOT_PAYABLE'); // khách chuyển hai lần
      const cod = await place();
      expect((await hook(txn(cod.body.data.code, Number(cod.body.data.totalAmount)))).body.data.result).toBe('NOT_PAYABLE');
      const o2 = await placeQr();
      expect((await hook(txn(o2.code, o2.total, { transferType: 'out' }))).body.data.result).toBe('IGNORED');
      expect((await hook(txn(o2.code, o2.total, { accountNumber: '999999999' }))).body.data.result).toBe('IGNORED');
      expect(await payStatus(o2.code)).toBe('UNPAID');
    });

    it('bảo vệ webhook: sai hoặc thiếu khóa 401, dữ liệu sai 400; admin mới xem được danh sách', async () => {
      const o = await placeQr();
      expect((await hook(txn(o.code, o.total), null)).status).toBe(401);
      expect((await hook(txn(o.code, o.total), 'sai-khoa-sai-khoa-sai-khoa')).status).toBe(401);
      expect(await payStatus(o.code)).toBe('UNPAID');
      expect((await hook({ id: 'x' })).status).toBe(400);
      expect((await api('GET', '/bank-transactions')).status).toBe(401);
    });
  });
});
