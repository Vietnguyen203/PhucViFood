// Test tích hợp xuyên module trên app monolith thật: MariaDB + bus sự kiện trong tiến trình (memory://), relay outbox bật.
// Luồng: khách đặt đơn (ordering gọi cổng catalog giữ hàng, cổng customer tạo khách) -> admin hủy đơn -> sự kiện đi qua
// outbox của ordering, relay, bus trong tiến trình -> consumer của catalog trả hàng về kho.
// Chạy: pnpm --filter @phucvi/standalone test:integration (cần MariaDB ở 127.0.0.1:3307 đã áp migration).
import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { PrismaService } from '@phucvi/database';
import { setupApp } from '@phucvi/shared-library/api';
import { generateJwtKeyPair, signAccessToken } from '@phucvi/shared-library/auth';
import { InProcessBus } from '@phucvi/shared-library/messaging';
import { uuidv7 } from '@phucvi/shared-library/utils';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig as gatewayConfig } from '../../gateway/src/config/app-config';
import { loadConfig as userConfig } from '../../user/src/config/app-config';
import { productSearchText } from '../../catalog/src/products/search-text';
import { STOCK_TRACKING_KEY } from '../../catalog/src/settings/catalog-settings.module';
import { configureMonolithGateway } from '../src/gateway-middleware';
import { MonolithAppModule } from '../src/monolith.module';

const enabled = process.env.RUN_INTEGRATION === '1';
const DB_URL = process.env.DATABASE_URL ?? 'mysql://root:mariadb@127.0.0.1:3307/phucvi_test';

describe.skipIf(!enabled)('app monolith: luồng xuyên module (MariaDB + bus trong tiến trình)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let base: string;
  let adminToken: string;
  const key = uuidv7().slice(-12);
  const phone = `09${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
  let categoryId = '';
  let productId = '';
  let orderId = '';
  let stockTrackingBefore: { value: unknown } | null = null;

  async function api(method: string, path: string, opts: { token?: string; body?: unknown } = {}) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
    return { status: res.status, body: (await res.json()) as any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  }
  const stock = async () => (await prisma.product.findUniqueOrThrow({ where: { id: productId } })).stockQuantity;

  beforeAll(async () => {
    process.env.DATABASE_URL = DB_URL; // PrismaService đọc DATABASE_URL
    InProcessBus.shared().reset();
    const env: Record<string, string> = {
      DATABASE_URL: DB_URL, JWT_PRIVATE_KEY: generateJwtKeyPair().privateKey, JWT_ISSUER: 'phucvi-it', RABBITMQ_URL: 'memory://',
      OUTBOX_PURGE_ENABLED: 'false', ORDER_EXPIRY_ENABLED: 'false', ORPHAN_SWEEP_ENABLED: 'false',
      MAIL_TRANSPORT: 'memory', PUBLIC_BASE_URL: 'https://shop.example.vn', RATE_LIMIT_ENABLED: 'false', BCRYPT_ROUNDS: '4',
    };
    app = await NestFactory.create(MonolithAppModule.forRoot(env), { logger: ['error', 'warn'] });
    setupApp(app, { globalPrefix: 'api' });
    configureMonolithGateway(app, gatewayConfig(env));
    await app.init();
    InProcessBus.shared().open(); // như main.ts: mở bus sau khi mọi consumer đã đăng ký
    await app.listen(0, '127.0.0.1');
    base = `${(await app.getUrl()).replace('[::1]', '127.0.0.1')}/api`;
    prisma = app.get(PrismaService);
    adminToken = signAccessToken({ id: uuidv7(), email: 'it-admin@example.com', role: 'ADMIN' }, userConfig(env).jwt);

    // Bật quản lý tồn kho cho test (mặc định tắt), trả lại như cũ sau khi chạy.
    stockTrackingBefore = await prisma.siteContent.findUnique({ where: { key: STOCK_TRACKING_KEY } });
    await prisma.siteContent.upsert({ where: { key: STOCK_TRACKING_KEY }, create: { key: STOCK_TRACKING_KEY, value: true }, update: { value: true } });
    categoryId = (await prisma.category.create({ data: { name: `IT DM ${key}`, slug: `it-dm-${key}` } })).id;
    const fields = { name: `IT SP ${key}`, slug: `it-sp-${key}`, sku: `IT-${key}`, unit: 'hộp' };
    productId = (await prisma.product.create({
      data: { categoryId, ...fields, searchText: productSearchText(fields), price: 100_000n, stockQuantity: 5, isVisible: true },
    })).id;
  });

  afterAll(async () => {
    if (prisma) {
      if (orderId) {
        await prisma.$executeRawUnsafe('DELETE FROM ordering_outbox_events WHERE aggregate_id = ?', orderId);
        await prisma.order.deleteMany({ where: { id: orderId } });
      }
      await prisma.stockMovement.deleteMany({ where: { productId } });
      await prisma.product.deleteMany({ where: { id: productId } });
      await prisma.category.deleteMany({ where: { id: categoryId } });
      if (stockTrackingBefore) await prisma.siteContent.update({ where: { key: STOCK_TRACKING_KEY }, data: { value: stockTrackingBefore.value as never } });
      else await prisma.siteContent.deleteMany({ where: { key: STOCK_TRACKING_KEY } });
      await prisma.customer.deleteMany({ where: { phone: `+84${phone.slice(1)}` } });
    }
    await app?.close();
  });

  it('health/services: ổn thì 200; có sự kiện outbox kẹt (gửi lỗi nhiều lần) thì 503 kèm số lượng để Cron và watchdog báo', async () => {
    const ok = await api('GET', '/health/services');
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ status: 'ok', stuckEvents: 0 });
    const id = uuidv7();
    // next_attempt_at ở xa: relay không lấy dòng giả này đi gửi.
    await prisma.$executeRawUnsafe(
      `INSERT INTO customer_outbox_events (id, aggregate_type, aggregate_id, event_type, payload, attempts, last_error, next_attempt_at)
       VALUES (?, 'Test', ?, 'test.stuck', '{}', 5, 'IT lỗi giả', '2099-01-01 00:00:00')`, id, uuidv7(),
    );
    try {
      const bad = await api('GET', '/health/services');
      expect(bad.status).toBe(503);
      expect(bad.body.data).toMatchObject({ status: 'degraded', stuckEvents: 1, database: { status: 'up' } });
    } finally {
      await prisma.$executeRawUnsafe('DELETE FROM customer_outbox_events WHERE id = ?', id);
    }
  });

  it('đặt đơn: trừ kho qua cổng catalog, tạo khách qua cổng customer, ghi sự kiện với source ordering', async () => {
    const r = await api('POST', '/public/orders', {
      body: {
        items: [{ productId, quantity: 2 }], paymentMethod: 'COD',
        customer: { fullName: `IT Khách ${key}`, phone, email: `it-${key}@example.com`, province: 'Thành phố Hà Nội', ward: 'Phường Cầu Giấy', addressLine: '12 Trần Thái Tông' },
      },
    });
    expect(r.status).toBe(201);
    const order = await prisma.order.findUniqueOrThrow({ where: { code: r.body.data.code } });
    orderId = order.id;
    expect(await stock()).toBe(3);
    const customer = await prisma.customer.findFirstOrThrow({ where: { phone: `+84${phone.slice(1)}` } });
    expect(order.customerId).toBe(customer.id);
    const [ev] = await prisma.$queryRawUnsafe<Array<{ source: string }>>(
      `SELECT JSON_UNQUOTE(JSON_EXTRACT(payload, '$.source')) AS source FROM ordering_outbox_events WHERE aggregate_id = ? LIMIT 1`, orderId,
    );
    expect(ev.source).toBe('ordering');
  });

  it('hủy đơn: sự kiện qua relay và bus trong tiến trình tới catalog, hàng được trả về kho', async () => {
    const r = await api('POST', `/orders/${orderId}/cancel`, { token: adminToken, body: { reason: 'IT hủy thử luồng xuyên module' } });
    expect(r.status).toBe(200);
    const pending = async () => Number((await prisma.$queryRawUnsafe<Array<{ n: bigint }>>(
      'SELECT COUNT(*) AS n FROM ordering_outbox_events WHERE aggregate_id = ? AND published_at IS NULL', orderId,
    ))[0].n);
    const deadline = Date.now() + 15_000;
    while (((await stock()) !== 5 || (await pending()) > 0) && Date.now() < deadline) await new Promise((res) => setTimeout(res, 200));
    expect(await stock()).toBe(5);
    expect(await pending()).toBe(0);
  });
});
