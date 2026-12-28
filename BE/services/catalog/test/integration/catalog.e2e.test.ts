// Test tích hợp service catalog: Postgres (catalog_db) + RabbitMQ thật, gọi API qua HTTP thật.
// Chạy: pnpm --filter @phucvi/catalog test:integration
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as amqp from 'amqplib';
import { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { setupApp } from '@phucvi/shared-library/api';
import type { OrdersPort } from '@phucvi/shared-library/ports';
import { portRequest, withPorts } from '@phucvi/shared-library/ports/testing';
import { generateJwtKeyPair, signAccessToken } from '@phucvi/shared-library/auth';
import { createEnvelope, EventTypes, StockMovementReasonCode, type EventEnvelope } from '@phucvi/shared-library/contracts';
import { RabbitMqClient } from '@phucvi/shared-library/messaging';
import { foldVietnamese, uuidv7 } from '@phucvi/shared-library/utils';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module';
import { loadConfig, type AppConfig } from '../../src/config/app-config';
import { STOCK_TRACKING_KEY } from '../../src/settings/catalog-settings.module';
import { PrismaService } from '../../src/prisma/prisma.service';
import { productSearchText } from '../../src/products/search-text';
import { OrphanReservationsService } from '../../src/stock/orphan-reservations.service';

/** Cặp khóa riêng của file test: service chỉ nhận khóa công khai, test giữ khóa riêng để ký token thay cho user service. */
const KEYS = generateJwtKeyPair();

const enabled = process.env.RUN_INTEGRATION === '1';
// Dùng 127.0.0.1 thay cho localhost: trên Windows, engine Prisma thử ::1 trước nên mỗi kết nối mới mất ~2 giây,
// vượt maxWait (2 giây) của $transaction => các giao dịch song song báo P2028 (500) dù code tồn kho đúng.
const DB_URL = process.env.DATABASE_URL ?? 'mysql://root:mariadb@127.0.0.1:3307/phucvi_test';
const RABBIT_URL = process.env.RABBITMQ_URL ?? 'amqp://phucvi:phucvi@127.0.0.1:5672';
const INTERNAL_KEY = 'integration-internal-key-1234567890';
const UPLOAD_DIR = mkdtempSync(join(tmpdir(), 'phucvi-uploads-it-'));
const rand = (n = 6) => Math.random().toString(36).slice(2, 2 + n).padEnd(n, '0');


// ───────── Ordering giả (cổng trong tiến trình): chỉ trả lời "mã đơn nào có thật" ─────────
class FakeOrdering implements OrdersPort {
  mode: 'ok' | 'down' = 'ok';
  readonly orders = new Set<string>();
  calls = 0;
  async existence({ orderIds }: { orderIds: string[] }) {
    this.calls++;
    if (this.mode === 'down') throw new Error('ordering lỗi');
    return { existing: orderIds.filter((i) => this.orders.has(i)) };
  }
  async customerOrderStats(): Promise<never> { throw new Error('không dùng'); }
  async recentOrders(): Promise<never> { throw new Error('không dùng'); }
  async teamRevenue(): Promise<never> { throw new Error('không dùng'); }
}

describe.skipIf(!enabled)('service catalog (HTTP + Postgres + RabbitMQ thật)', () => {
  const ordering = new FakeOrdering();
  let app: INestApplication;
  let prisma: PrismaService;
  let config: AppConfig;
  let base: string;
  let publisher: RabbitMqClient;
  let rawConn: Awaited<ReturnType<typeof amqp.connect>>;
  const publishedEventIds: string[] = [];

  // ───────── Hỗ trợ ─────────
  const token = (role: 'ADMIN' | 'AFFILIATE') => signAccessToken({ id: uuidv7(), email: `${rand()}@example.com`, role }, { ...config.jwt, privateKey: KEYS.privateKey });
  const admin = () => token('ADMIN');
  const internal = { 'x-internal-key': INTERNAL_KEY };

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
  const reserve = (orderId: string, items: Array<{ productId: string; quantity: number }>) =>
    api('POST', '/internal/stock/reserve', { body: { orderId, items }, headers: internal });
  let originalStockTracking: { value: unknown } | null = null;
  const setStockTracking = async (on: boolean) => {
    await prisma.siteContent.upsert({ where: { key: STOCK_TRACKING_KEY }, create: { key: STOCK_TRACKING_KEY, value: on }, update: { value: on } });
  };
  const release = (orderId: string) => api('POST', '/internal/stock/release', { body: { orderId }, headers: internal });

  async function waitFor<T>(fn: () => Promise<T | undefined | null | false>, what: string, ms = 10_000): Promise<T> {
    const start = Date.now();
    for (;;) {
      const v = await fn();
      if (v) return v;
      if (Date.now() - start > ms) throw new Error(`Hết thời gian chờ: ${what}`);
      await new Promise((r) => setTimeout(r, 60));
    }
  }

  async function dbCategory(over: { isActive?: boolean; sortOrder?: number } = {}) {
    const key = rand();
    return prisma.category.create({ data: { name: `IT ${key}`, slug: `it-${key}`, isActive: over.isActive ?? true, sortOrder: over.sortOrder ?? 0 } });
  }
  async function dbProduct(over: { categoryId?: string; price?: number; originalPrice?: number; stock?: number; visible?: boolean; deleted?: boolean } = {}) {
    const key = rand();
    const categoryId = over.categoryId ?? (await dbCategory()).id;
    return prisma.product.create({
      data: {
        categoryId, name: `IT sản phẩm ${key}`, slug: `it-${key}`, sku: `IT-${key}`, unit: 'hộp 500g',
        searchText: productSearchText({ name: `IT sản phẩm ${key}`, slug: `it-${key}`, sku: `IT-${key}`, unit: 'hộp 500g' }),
        price: BigInt(over.price ?? 100_000), originalPrice: over.originalPrice ? BigInt(over.originalPrice) : null,
        stockQuantity: over.stock ?? 10, isVisible: over.visible ?? true, deletedAt: over.deleted ? new Date() : null,
      },
    });
  }
  const stockOf = async (id: string) => (await prisma.product.findUniqueOrThrow({ where: { id } })).stockQuantity;
  const movementsOf = (orderId: string) => prisma.stockMovement.findMany({ where: { orderId }, orderBy: { createdAt: 'asc' } });

  const statusEvent = (orderId: string, to: 'CANCELLED' | 'COMPLETED' | 'RETURNED'): EventEnvelope<'ordering.order.status_changed'> =>
    createEnvelope({
      type: EventTypes.ORDER_STATUS_CHANGED, source: 'ordering', aggregateType: 'Order', aggregateId: orderId,
      payload: { orderId, code: `IT-${rand(6).toUpperCase()}`, fromStatus: null, toStatus: to, actorType: 'ADMIN', actorId: null, at: new Date().toISOString(), receivedBy: null },
    });
  const waitProcessed = (eventId: string) => waitFor(async () => {
    const r = await prisma.$queryRawUnsafe<Array<{ n: bigint }>>(`SELECT count(*) AS n FROM catalog_inbox_events WHERE message_id = ?`, eventId);
    return Number(r[0].n) > 0;
  }, `sự kiện ${eventId} được xử lý`);

  beforeAll(async () => {
    process.env.DATABASE_URL = DB_URL;
    config = loadConfig({
      DATABASE_URL: DB_URL, RABBITMQ_URL: RABBIT_URL, JWT_PUBLIC_KEY: KEYS.publicKey,
      JWT_ISSUER: 'phucvi-it', CATALOG_EVENT_QUEUE: `catalog.it.${rand(8)}`, OUTBOX_RELAY_ENABLED: 'false',
      ORPHAN_SWEEP_ENABLED: 'false', // test gọi runOnce() trực tiếp
      PUBLIC_BASE_URL: 'https://shop.example.vn', SEO_INDEX: 'true',
      UPLOAD_DIR,
    });
    app = await NestFactory.create(withPorts(AppModule.forRoot(config), { orders: ordering }), { logger: false });
    setupApp(app, { globalPrefix: 'api' });
    await app.listen(0);
    base = `${(await app.getUrl()).replace('[::1]', 'localhost')}/api`;
    prisma = app.get(PrismaService);
    publisher = new RabbitMqClient({ url: RABBIT_URL, serviceName: 'ordering' });
    await publisher.connect(5);
    rawConn = await amqp.connect(RABBIT_URL);
    // Các test kho bên dưới viết cho lúc BẬT quản lý tồn kho; giữ lại giá trị cũ để trả về sau.
    originalStockTracking = await prisma.siteContent.findUnique({ where: { key: STOCK_TRACKING_KEY } });
    await setStockTracking(true);
  });

  afterAll(async () => {
    if (originalStockTracking) await prisma.siteContent.update({ where: { key: STOCK_TRACKING_KEY }, data: { value: originalStockTracking.value as boolean } });
    else await prisma.siteContent.deleteMany({ where: { key: STOCK_TRACKING_KEY } });
    rmSync(UPLOAD_DIR, { recursive: true, force: true });
    await prisma.$executeRawUnsafe(`DELETE FROM stock_movements WHERE product_id IN (SELECT id FROM products WHERE slug LIKE 'it-%')`);
    await prisma.$executeRawUnsafe(`DELETE FROM product_combo_items WHERE product_id IN (SELECT id FROM products WHERE slug LIKE 'it-%')`);
    await prisma.$executeRawUnsafe(`DELETE FROM products WHERE slug LIKE 'it-%'`);
    await prisma.$executeRawUnsafe(`DELETE FROM categories WHERE slug LIKE 'it-%'`);
    await prisma.$executeRawUnsafe(`DELETE FROM catalog_inbox_events WHERE JSON_CONTAINS(?, JSON_QUOTE(message_id))`, JSON.stringify(publishedEventIds));
    const ch = await rawConn.createChannel();
    await ch.deleteQueue(config.eventQueue).catch(() => undefined);
    await ch.deleteQueue(`${config.eventQueue}.dlq`).catch(() => undefined);
    await rawConn.close();
    await publisher.close();
    await app.close();
  });

  // ═════════════════════════ Phân quyền ═════════════════════════
  describe('phân quyền', () => {
    it('xem hàng công khai; quản trị cần ADMIN; API nội bộ cần khóa', async () => {
      expect((await api('GET', '/public/categories')).status).toBe(200);
      expect((await api('GET', '/public/products')).status).toBe(200);
      expect((await api('GET', '/health')).status).toBe(200);

      expect((await api('GET', '/products')).status).toBe(401);
      expect((await api('GET', '/products', { token: token('AFFILIATE') })).status).toBe(403);
      expect((await api('POST', '/categories', { token: token('AFFILIATE'), body: { name: 'x' } })).status).toBe(403);
      expect((await api('POST', `/products/${uuidv7()}/stock-adjustments`, { token: token('AFFILIATE'), body: { delta: 1, note: 'abc' } })).status).toBe(403);
    });
  });

  // ═════════════════════════ Khách xem hàng ═════════════════════════
  describe('khách xem hàng (công khai)', () => {
    it('danh mục: chỉ danh mục đang bật, theo thứ tự sortOrder', async () => {
      const a = await dbCategory({ sortOrder: 9100 });
      const b = await dbCategory({ sortOrder: 9050 });
      const off = await dbCategory({ isActive: false, sortOrder: 9000 });
      const list = (await api('GET', '/public/categories')).body.data as Array<{ id: string }>;
      const ids = list.map((c) => c.id);
      expect(ids).toContain(a.id);
      expect(ids).not.toContain(off.id);
      expect(ids.indexOf(b.id)).toBeLessThan(ids.indexOf(a.id)); // 9050 trước 9100
      expect(Object.keys(list.find((c: any) => c.id === a.id)!).sort()).toEqual(['id', 'imageUrl', 'name', 'slug']);
    });

    it('sản phẩm: chỉ hiển thị, chưa xóa, thuộc danh mục bật; không lộ số tồn kho', async () => {
      const cat = await dbCategory();
      const visible = await dbProduct({ categoryId: cat.id, price: 180_000, originalPrice: 200_000, stock: 7 });
      const outOfStock = await dbProduct({ categoryId: cat.id, stock: 0 });
      await dbProduct({ categoryId: cat.id, visible: false });
      await dbProduct({ categoryId: cat.id, deleted: true });
      const offCat = await dbCategory({ isActive: false });
      const inOffCat = await dbProduct({ categoryId: offCat.id });

      const r = await api('GET', `/public/products?filter[categoryId]=${cat.id}&sort=-price`);
      expect(r.status).toBe(200);
      expect(r.body.data.map((p: any) => p.id).sort()).toEqual([visible.id, outOfStock.id].sort());
      const v = r.body.data.find((p: any) => p.id === visible.id);
      expect(v).toMatchObject({ price: 180_000, originalPrice: 200_000, discountPercent: 10, inStock: true, category: { id: cat.id } });
      expect(r.body.data.find((p: any) => p.id === outOfStock.id).inStock).toBe(false);
      expect(JSON.stringify(r.body)).not.toMatch(/stockQuantity|deletedAt|isVisible/);
      expect((await api('GET', `/public/products?filter[categoryId]=${offCat.id}`)).body.data).toEqual([]);
      expect((await api('GET', `/public/products/${inOffCat.slug}`)).status).toBe(404);
    });

    it('lọc theo khoảng giá, tìm kiếm, sắp xếp, phân trang; query sai bị từ chối', async () => {
      const cat = await dbCategory();
      const [p1, p2, p3] = [await dbProduct({ categoryId: cat.id, price: 50_000 }), await dbProduct({ categoryId: cat.id, price: 150_000 }), await dbProduct({ categoryId: cat.id, price: 250_000 })];
      const range = await api('GET', `/public/products?filter[categoryId]=${cat.id}&filter[price][gte]=100000&filter[price][lte]=200000`);
      expect(range.body.data.map((p: any) => p.id)).toEqual([p2.id]);

      const page = await api('GET', `/public/products?filter[categoryId]=${cat.id}&sort=price&page=2&pageSize=2`);
      expect(page.body.meta.pagination).toMatchObject({ page: 2, pageSize: 2, total: 3, totalPages: 2 });
      expect(page.body.data.map((p: any) => p.id)).toEqual([p3.id]);

      const found = await api('GET', `/public/products?q=${encodeURIComponent(p1.name)}`);
      expect(found.body.data.map((p: any) => p.id)).toEqual([p1.id]);

      expect((await api('GET', '/public/products?sort=stockQuantity')).status).toBe(400); // không cho sắp theo tồn kho
      expect((await api('GET', '/public/products?filter[isVisible]=false')).status).toBe(400); // không cho lọc ẩn hiện
      expect((await api('GET', '/public/products?filter[categoryId]=abc')).status).toBe(400);
    });

    it('chi tiết theo slug (không phân biệt hoa thường); ẩn hoặc đã xóa thì 404', async () => {
      const p = await dbProduct();
      const r = await api('GET', `/public/products/${p.slug.toUpperCase()}`);
      expect(r.status).toBe(200);
      expect(r.body.data).toMatchObject({ id: p.id, unit: 'hộp 500g', inStock: true });
      expect((await api('GET', `/public/products/${(await dbProduct({ visible: false })).slug}`)).status).toBe(404);
      expect((await api('GET', `/public/products/${(await dbProduct({ deleted: true })).slug}`)).status).toBe(404);
      expect((await api('GET', '/public/products/khong-co-san-pham-nay')).status).toBe(404);
    });
  });

  // ═════════════════════════ Admin: danh mục ═════════════════════════
  describe('admin: danh mục', () => {
    it('tạo (slug tự sinh không dấu), trùng slug, sửa, tắt, xóa', async () => {
      const t = admin();
      const key = rand(5);
      const created = await api('POST', '/categories', { token: t, body: { name: `IT ${key} Hải sản khô`, sortOrder: 5 } });
      expect(created.status).toBe(201);
      expect(created.body.data).toMatchObject({ slug: `it-${key}-hai-san-kho`, sortOrder: 5, isActive: true });
      const id = created.body.data.id;

      expect((await api('POST', '/categories', { token: t, body: { name: 'Trùng', slug: `it-${key}-hai-san-kho` } })).status).toBe(409);
      expect((await api('POST', '/categories', { token: t, body: { name: 'Sai slug', slug: 'Sai Slug!' } })).status).toBe(400);
      expect((await api('POST', '/categories', { token: t, body: { name: '' } })).status).toBe(400);

      // Tên trùng gốc thì slug tự thêm số.
      const second = await api('POST', '/categories', { token: t, body: { name: `IT ${key} Hải sản khô` } });
      expect(second.body.data.slug).toBe(`it-${key}-hai-san-kho-2`);

      expect((await api('PATCH', `/categories/${id}`, { token: t, body: { isActive: false, name: `IT ${key} Đã tắt` } })).body.data).toMatchObject({ isActive: false, name: `IT ${key} Đã tắt` });
      expect((await api('PATCH', `/categories/${id}`, { token: t, body: { slug: second.body.data.slug } })).status).toBe(409);
      expect((await api('GET', `/categories?q=it-${key}&filter[isActive]=false`, { token: t })).body.data.map((c: any) => c.id)).toEqual([id]);

      expect((await api('DELETE', `/categories/${id}`, { token: t })).status).toBe(200); // danh mục trống xóa được
      expect((await api('GET', `/categories/${id}`, { token: t })).status).toBe(404);
    });

    it('không xóa được danh mục còn sản phẩm', async () => {
      const p = await dbProduct();
      const r = await api('DELETE', `/categories/${p.categoryId}`, { token: admin() });
      expect(r.status).toBe(409);
      expect(r.body.error.message).toMatch(/còn \d+ sản phẩm/);
    });

    it('danh mục chỉ còn sản phẩm đã xóa thì xóa được: biến khỏi danh sách, không gán thêm sản phẩm được', async () => {
      const t = admin();
      const key = `it-${Math.random().toString(36).slice(2, 8)}`;
      const cat = (await api('POST', '/categories', { token: t, body: { name: `IT ${key}`, slug: key } })).body.data;
      const product = await api('POST', '/products', { token: t, body: { categoryId: cat.id, name: `IT SP ${key}`, price: 10_000, stockQuantity: 1 } });
      expect(product.status).toBe(201);
      // còn sản phẩm đang tồn tại: bị chặn, thông báo nêu số lượng
      const blocked = await api('DELETE', `/categories/${cat.id}`, { token: t });
      expect(blocked.status).toBe(409);
      expect(blocked.body.error.message).toContain('còn 1 sản phẩm');
      // xóa sản phẩm (xóa mềm) rồi xóa danh mục
      expect((await api('DELETE', `/products/${product.body.data.id}`, { token: t })).status).toBe(200);
      // ảnh đại diện: đặt, đọc ở phía khách, gỡ; link sai bị chặn
      const withImg = await api('PATCH', `/categories/${cat.id}`, { token: t, body: { imageUrl: 'https://cdn.example.com/c.jpg' } });
      expect(withImg.body.data.imageUrl).toBe('https://cdn.example.com/c.jpg');
      expect((await api('GET', '/public/categories')).body.data.find((c: any) => c.id === cat.id).imageUrl).toBe('https://cdn.example.com/c.jpg');
      expect((await api('PATCH', `/categories/${cat.id}`, { token: t, body: { imageUrl: 'javascript:alert(1)' } })).status).toBe(400);
      expect((await api('PATCH', `/categories/${cat.id}`, { token: t, body: { imageUrl: null } })).body.data.imageUrl).toBeNull();
      expect((await api('DELETE', `/categories/${cat.id}`, { token: t })).status).toBe(200);
      expect((await api('GET', `/categories/${cat.id}`, { token: t })).status).toBe(404);
      expect((await api('GET', '/public/categories')).body.data.some((c: any) => c.id === cat.id)).toBe(false);
      const again = await api('POST', '/products', { token: t, body: { categoryId: cat.id, name: `IT SP2 ${key}`, price: 10_000, stockQuantity: 1 } });
      expect(again.status).toBe(400); // danh mục đã xóa không còn để gán
    });
  });

  // ═════════════════════════ Admin: sản phẩm ═════════════════════════
  describe('Ô tròn lối tắt trang chủ', () => {
    const mk = (over: Record<string, unknown> = {}) => ({ title: `IT tắt ${rand(5)}`, imageUrl: 'https://cdn.example.com/i.png', ...over });
    const cleanup = async () => { await prisma.$executeRawUnsafe(`DELETE FROM shortcuts WHERE title LIKE 'IT tắt %'`); };

    it('admin tạo, sửa, xóa; khách chỉ thấy ô đang bật, đúng thứ tự, không lộ trường quản trị', async () => {
      await cleanup();
      const t = admin();
      const key = rand(4);
      const a = await api('POST', '/shortcuts', { token: t, body: mk({ title: `IT tắt ${key} B`, sortOrder: 2, linkUrl: '/tin-tuc/bai-viet-1' }) });
      const b = await api('POST', '/shortcuts', { token: t, body: mk({ title: `IT tắt ${key} A`, sortOrder: 1, linkUrl: 'https://example.com/bai' }) });
      const off = await api('POST', '/shortcuts', { token: t, body: mk({ title: `IT tắt ${key} tắt`, isActive: false }) });
      for (const r of [a, b, off]) expect(r.status).toBe(201);
      const mine = (list: any[]) => list.filter((c) => c.title.startsWith(`IT tắt ${key}`));
      let pub = (await api('GET', '/public/shortcuts')).body.data;
      expect(mine(pub).map((c: any) => c.title)).toEqual([`IT tắt ${key} A`, `IT tắt ${key} B`]);
      expect(Object.keys(pub[0]).sort()).toEqual(['id', 'imageUrl', 'linkUrl', 'title']);
      expect((await api('PATCH', `/shortcuts/${off.body.data.id}`, { token: t, body: { isActive: true } })).body.data.isActive).toBe(true);
      expect((await api('PATCH', `/shortcuts/${a.body.data.id}`, { token: t, body: { linkUrl: null } })).body.data.linkUrl).toBeNull();
      pub = (await api('GET', '/public/shortcuts')).body.data;
      expect(mine(pub)).toHaveLength(3);
      expect((await api('DELETE', `/shortcuts/${b.body.data.id}`, { token: t })).status).toBe(200);
      expect((await api('GET', `/shortcuts/${b.body.data.id}`, { token: t })).status).toBe(404);
      await cleanup();
    });

    it('hai bộ ô: máy tính (mặc định) và điện thoại; điện thoại chưa có ô đang bật thì dùng bộ máy tính', async () => {
      await cleanup();
      const t = admin();
      const key = rand(4);
      const mine = (list: any[]) => list.filter((c) => c.title.startsWith(`IT tắt ${key}`)).map((c) => c.title);
      const desk = await api('POST', '/shortcuts', { token: t, body: mk({ title: `IT tắt ${key} máy tính` }) });
      expect(desk.body.data.device).toBe('DESKTOP');
      // Điện thoại chưa có bộ riêng (không tính ô của test): nhận bộ máy tính.
      const realMobile = await prisma.shortcut.count({ where: { device: 2, isActive: true, NOT: { title: { startsWith: 'IT tắt ' } } } });
      if (realMobile === 0) expect(mine((await api('GET', '/public/shortcuts?device=MOBILE')).body.data)).toEqual([`IT tắt ${key} máy tính`]);
      const mob = await api('POST', '/shortcuts', { token: t, body: mk({ title: `IT tắt ${key} điện thoại`, device: 'MOBILE' }) });
      expect(mob.body.data.device).toBe('MOBILE');
      expect(mine((await api('GET', '/public/shortcuts?device=MOBILE')).body.data)).toEqual([`IT tắt ${key} điện thoại`]);
      expect(mine((await api('GET', '/public/shortcuts')).body.data)).toEqual([`IT tắt ${key} máy tính`]);
      expect(mine((await api('GET', '/public/shortcuts?device=desktop')).body.data)).toEqual([`IT tắt ${key} máy tính`]);
      // Admin lọc theo bộ, chuyển ô sang bộ khác
      const listMobile = (await api('GET', '/shortcuts?filter[device]=MOBILE&pageSize=100', { token: t })).body.data;
      expect(listMobile.every((c: any) => c.device === 'MOBILE')).toBe(true);
      expect((await api('PATCH', `/shortcuts/${desk.body.data.id}`, { token: t, body: { device: 'MOBILE' } })).body.data.device).toBe('MOBILE');
      expect((await api('POST', '/shortcuts', { token: t, body: mk({ device: 'TABLET' }) })).status).toBe(400);
      await cleanup();
    });

    it('chặn: không đăng nhập, không phải ADMIN, dữ liệu sai', async () => {
      expect((await api('POST', '/shortcuts', { body: mk() })).status).toBe(401);
      expect((await api('POST', '/shortcuts', { token: token('AFFILIATE'), body: mk() })).status).toBe(403);
      const t = admin();
      const bad: Array<Record<string, unknown>> = [
        { title: '' }, { title: 'x'.repeat(41) }, { imageUrl: 'javascript:alert(1)' }, { imageUrl: undefined }, { linkUrl: 'javascript:alert(1)' }, { linkUrl: '//evil.example' }, { sortOrder: -1 },
      ];
      for (const patch of bad) expect((await api('POST', '/shortcuts', { token: t, body: mk(patch) })).status, JSON.stringify(patch)).toBe(400);
      await cleanup();
    });

    it('phiên bản nội dung đổi khi thêm, sửa, xóa (giao diện dựa vào đây để tự cập nhật)', async () => {
      await cleanup();
      const t = admin();
      const ver = async () => (await api('GET', '/public/content-version')).body.data.version as string;
      const wait = () => new Promise((r) => setTimeout(r, 2_100)); // máy chủ dùng lại kết quả trong 2 giây
      const v0 = await ver();
      expect(v0).toMatch(/^[0-9a-f]{16}$/);
      const c = await api('POST', '/shortcuts', { token: t, body: mk() });
      await wait();
      const v1 = await ver();
      expect(v1).not.toBe(v0);
      await api('PATCH', `/shortcuts/${c.body.data.id}`, { token: t, body: { title: `IT tắt ${rand(5)}` } });
      await wait();
      const v2 = await ver();
      expect(v2).not.toBe(v1);
      await api('DELETE', `/shortcuts/${c.body.data.id}`, { token: t });
      await wait();
      expect(await ver()).not.toBe(v2);
      await cleanup();
    });

    it('khách chỉ nhận tối đa 10 ô', async () => {
      await cleanup();
      const t = admin();
      for (let i = 0; i < 12; i++) expect((await api('POST', '/shortcuts', { token: t, body: mk({ sortOrder: 9000 + i }) })).status).toBe(201);
      const pub = (await api('GET', '/public/shortcuts')).body.data;
      expect(pub.length).toBeLessThanOrEqual(10);
      await cleanup();
    });
  });

  describe('Bài viết tin tức', () => {
    const mk = (over: Record<string, unknown> = {}) => ({
      title: `IT bài ${rand(5)}`, category: 'Bí quyết', excerpt: 'Mô tả ngắn', coverImageUrl: 'https://cdn.example.com/c.png', body: 'Đoạn một\n\n## Phụ\n\n- a\n- b', ...over,
    });
    const cleanup = async () => { await prisma.$executeRawUnsafe(`DELETE FROM articles WHERE title LIKE 'IT bài %'`); };

    it('admin tạo bản nháp, đăng, sửa, xóa; khách chỉ thấy bài đang đăng, mới nhất trước', async () => {
      await cleanup();
      const t = admin();
      const key = rand(4);
      const draft = await api('POST', '/articles', { token: t, body: mk({ title: `IT bài ${key} nháp` }) });
      expect(draft.status).toBe(201);
      expect(draft.body.data.isPublished).toBe(false);
      expect(draft.body.data.publishedAt).toBeNull();
      expect(draft.body.data.slug).toMatch(/^[a-z0-9-]+$/);
      const mine = (list: any[]) => list.filter((a) => a.title.startsWith(`IT bài ${key}`));
      expect(mine((await api('GET', '/public/articles')).body.data)).toHaveLength(0);
      expect((await api('GET', `/public/articles/${draft.body.data.slug}`)).status).toBe(404); // nháp không lộ ra

      const first = await api('PATCH', `/articles/${draft.body.data.id}`, { token: t, body: { isPublished: true } });
      const at = first.body.data.publishedAt;
      expect(at).not.toBeNull();
      await new Promise((r) => setTimeout(r, 15));
      const second = await api('POST', '/articles', { token: t, body: mk({ title: `IT bài ${key} mới`, isPublished: true }) });
      expect(second.body.data.publishedAt).not.toBeNull();
      const pub = (await api('GET', '/public/articles')).body.data;
      expect(mine(pub).map((a: any) => a.title)).toEqual([`IT bài ${key} mới`, `IT bài ${key} nháp`]);
      expect(Object.keys(pub[0]).sort()).toEqual(['category', 'coverImageUrl', 'excerpt', 'publishedAt', 'slug', 'title']); // danh sách không kèm thân bài
      const detail = (await api('GET', `/public/articles/${draft.body.data.slug}`)).body.data;
      expect(detail.body).toContain('## Phụ');

      // tắt rồi bật lại không đổi ngày đăng
      await api('PATCH', `/articles/${draft.body.data.id}`, { token: t, body: { isPublished: false } });
      expect((await api('GET', `/public/articles/${draft.body.data.slug}`)).status).toBe(404);
      const again = await api('PATCH', `/articles/${draft.body.data.id}`, { token: t, body: { isPublished: true } });
      expect(again.body.data.publishedAt).toBe(at);

      expect((await api('DELETE', `/articles/${second.body.data.id}`, { token: t })).status).toBe(200);
      expect((await api('GET', `/articles/${second.body.data.id}`, { token: t })).status).toBe(404);
      await cleanup();
    });

    it('slug: tự sinh không dấu, trùng thì từ chối khi đặt tay', async () => {
      await cleanup();
      const t = admin();
      const slug = `it-bai-${rand(6).toLowerCase()}`;
      expect((await api('POST', '/articles', { token: t, body: mk({ slug }) })).status).toBe(201);
      expect((await api('POST', '/articles', { token: t, body: mk({ slug }) })).status).toBe(409);
      const auto = await api('POST', '/articles', { token: t, body: mk({ title: 'IT bài Đặc sản Việt' }) });
      expect(auto.body.data.slug).toMatch(/^it-bai-dac-san-viet/);
      await cleanup();
    });

    it('chặn: không đăng nhập, không phải ADMIN, dữ liệu sai', async () => {
      expect((await api('POST', '/articles', { body: mk() })).status).toBe(401);
      expect((await api('POST', '/articles', { token: token('AFFILIATE'), body: mk() })).status).toBe(403);
      expect((await api('GET', '/articles')).status).toBe(401);
      const t = admin();
      const bad: Array<Record<string, unknown>> = [
        { title: '' }, { title: 'x'.repeat(201) }, { category: '' }, { excerpt: 'x'.repeat(301) }, { coverImageUrl: 'javascript:alert(1)' }, { body: '' }, { body: 'x'.repeat(20001) }, { slug: 'Có Dấu' },
      ];
      for (const patch of bad) expect((await api('POST', '/articles', { token: t, body: mk(patch) })).status, JSON.stringify(patch)).toBe(400);
      expect((await api('GET', '/public/articles/khong-co-bai-nay')).status).toBe(404);
      await cleanup();
    });
  });

  describe('Landing page', () => {
    const cleanup = async () => { await prisma.$executeRawUnsafe(`DELETE FROM landing_pages WHERE title LIKE 'IT trang %'`); };

    it('mục Sự kiện trên menu: lấy trang đang hiện vừa lưu gần nhất; bản nháp không tính', async () => {
      await cleanup();
      const t = admin();
      const pub = async () => (await api('GET', '/public/catalog-settings')).body.data.eventPage;
      try {
        const a = (await api('POST', '/landing-pages', { token: t, body: { title: `IT trang ${rand(5)}`, isPublished: true, blocks: [{ type: 'hero', title: 'A' }] } })).body.data;
        const b = (await api('POST', '/landing-pages', { token: t, body: { title: `IT trang ${rand(5)}`, isPublished: true, blocks: [{ type: 'hero', title: 'B' }] } })).body.data;
        expect(await pub()).toEqual({ slug: b.slug, title: b.title });
        // Bản nháp lưu sau cùng vẫn không lên menu.
        await api('POST', '/landing-pages', { token: t, body: { title: `IT trang ${rand(5)}`, blocks: [{ type: 'hero', title: 'C' }] } });
        expect(await pub()).toEqual({ slug: b.slug, title: b.title });
        // Lưu lại trang cũ hơn (đang hiện) thì trang đó lên menu.
        await api('PATCH', `/landing-pages/${a.id}`, { token: t, body: { title: a.title } });
        expect(await pub()).toEqual({ slug: a.slug, title: a.title });
        // Ẩn trang đang trên menu thì menu về trang đang hiện lưu gần nhất còn lại.
        await api('PATCH', `/landing-pages/${a.id}`, { token: t, body: { isPublished: false } });
        expect(await pub()).toEqual({ slug: b.slug, title: b.title });
      } finally {
        await cleanup();
      }
    });

    it('chủ đề màu: mặc định DEFAULT, đổi được, khách nhận theme; giá trị lạ 400', async () => {
      await cleanup();
      const t = admin();
      const created = await api('POST', '/landing-pages', { token: t, body: { title: `IT trang ${rand(5)}`, blocks: [{ type: 'hero', title: 'A' }] } });
      expect(created.body.data.theme).toBe('DEFAULT');
      const page = created.body.data;
      expect((await api('PATCH', `/landing-pages/${page.id}`, { token: t, body: { theme: 'XMAS' } })).status).toBe(400);
      const upd = await api('PATCH', `/landing-pages/${page.id}`, { token: t, body: { theme: 'TET', isPublished: true } });
      expect(upd.body.data.theme).toBe('TET');
      expect((await api('GET', `/public/landing-pages/${page.slug}`)).body.data.theme).toBe('TET');
      const withTheme = await api('POST', '/landing-pages', { token: t, body: { title: `IT trang ${rand(5)}`, theme: 'NOEL', blocks: [{ type: 'letter', text: 'Thư' }] } });
      expect(withTheme.body.data).toMatchObject({ theme: 'NOEL', blocks: [{ type: 'letter', text: 'Thư' }] });
      await cleanup();
    });

    it('admin ghép khối, xem trước bản nháp; khách chỉ thấy trang đang bật, sản phẩm đúng thứ tự và đang bán', async () => {
      await cleanup();
      const t = admin();
      const cat = await dbCategory();
      const a = await dbProduct({ categoryId: cat.id });
      const b = await dbProduct({ categoryId: cat.id });
      const hidden = await dbProduct({ categoryId: cat.id, visible: false });
      const blocks = [
        { type: 'hero', title: 'Quà Tết', ctaLabel: 'Xem quà', ctaUrl: '/search' },
        { type: 'products', productSlugs: [b.slug, hidden.slug, a.slug] },
        { type: 'products', categorySlug: cat.slug, limit: 1 },
      ];
      const created = await api('POST', '/landing-pages', { token: t, body: { title: `IT trang ${rand(5)}`, blocks } });
      expect(created.status).toBe(201);
      const page = created.body.data;
      expect(page.isPublished).toBe(false);
      expect(page.blocks).toHaveLength(3);
      expect((await api('GET', `/public/landing-pages/${page.slug}`)).status).toBe(404); // nháp không lộ ra

      const preview = (await api('GET', `/landing-pages/${page.id}/preview`, { token: t })).body.data;
      expect(preview.blocks[1].products.map((p: any) => p.slug)).toEqual([b.slug, a.slug]); // bỏ sản phẩm ẩn, giữ thứ tự
      expect(preview.blocks[2].products).toHaveLength(1);
      expect(preview.blocks[1].products[0]).not.toHaveProperty('stockQuantity');

      await api('PATCH', `/landing-pages/${page.id}`, { token: t, body: { isPublished: true } });
      const pub = await api('GET', `/public/landing-pages/${page.slug}`);
      expect(pub.status).toBe(200);
      expect(pub.body.data.blocks[0]).toEqual(blocks[0]);
      expect(pub.body.data).not.toHaveProperty('id');
      await cleanup();
    });

    it('chặn: không phải ADMIN, khối sai báo lỗi theo vị trí', async () => {
      const body = { title: `IT trang ${rand(5)}`, blocks: [] };
      expect((await api('POST', '/landing-pages', { body })).status).toBe(401);
      expect((await api('POST', '/landing-pages', { token: token('AFFILIATE'), body })).status).toBe(403);
      const bad = await api('POST', '/landing-pages', { token: admin(), body: { ...body, blocks: [{ type: 'cta', title: 'x', ctaLabel: 'x', ctaUrl: 'javascript:alert(1)' }] } });
      expect(bad.status).toBe(400);
      expect(JSON.stringify(bad.body)).toContain('blocks[0].ctaUrl');
      expect((await api('GET', '/public/landing-pages/khong-co-trang-nay')).status).toBe(404);
      await cleanup();
    });
  });

  describe('Câu chuyện thương hiệu (site-contents)', () => {
    // Database Docker dùng chung với dữ liệu thử của người dùng: giữ lại bản đang có rồi trả về như cũ.
    let original: { value: unknown } | null = null;
    beforeAll(async () => { original = await prisma.siteContent.findUnique({ where: { key: 'home.brand_story' } }); });
    afterAll(async () => {
      await prisma.siteContent.deleteMany({ where: { key: 'home.brand_story' } });
      if (original) await prisma.siteContent.create({ data: { key: 'home.brand_story', value: original.value as object } });
    });
    const story = { isVisible: true, eyebrow: 'IT câu chuyện', title: 'IT tiêu đề', body: 'Đoạn một.\n\nĐoạn hai.', imageUrl: null, ctaLabel: 'Tìm hiểu', ctaUrl: '/info/about' };

    it('chưa cấu hình thì khách nhận configured:false; admin lưu xong khách thấy đúng nội dung', async () => {
      await prisma.siteContent.deleteMany({ where: { key: 'home.brand_story' } });
      expect((await api('GET', '/public/site-contents/brand-story')).body.data).toEqual({ configured: false });
      expect((await api('GET', '/site-contents/brand-story', { token: admin() })).body.data).toBeNull();

      const saved = await api('PUT', '/site-contents/brand-story', { token: admin(), body: { ...story, eyebrow: '  ', title: '  IT tiêu đề  ' } });
      expect(saved.status).toBe(200);
      expect(saved.body.data.value).toEqual({ ...story, eyebrow: null }); // ô trống thành null, cắt khoảng trắng
      expect(typeof saved.body.data.updatedAt).toBe('string');
      expect((await api('GET', '/public/site-contents/brand-story')).body.data).toEqual({ ...story, eyebrow: null, configured: true });

      await api('PUT', '/site-contents/brand-story', { token: admin(), body: { ...story, isVisible: false, ctaLabel: null, ctaUrl: null } });
      const pub = (await api('GET', '/public/site-contents/brand-story')).body.data;
      expect(pub).toMatchObject({ isVisible: false, ctaLabel: null, ctaUrl: null, configured: true });
      expect(await prisma.siteContent.count({ where: { key: 'home.brand_story' } })).toBe(1); // lưu đè, không thêm dòng
    });

    it('chặn: không phải ADMIN; nút thiếu chữ hoặc đích; link nguy hiểm', async () => {
      expect((await api('GET', '/site-contents/brand-story')).status).toBe(401);
      expect((await api('PUT', '/site-contents/brand-story', { token: token('AFFILIATE'), body: story })).status).toBe(403);
      const half = await api('PUT', '/site-contents/brand-story', { token: admin(), body: { ...story, ctaUrl: null } });
      expect(half.status).toBe(400);
      expect(JSON.stringify(half.body)).toContain('ctaUrl');
      expect((await api('PUT', '/site-contents/brand-story', { token: admin(), body: { ...story, ctaUrl: 'javascript:alert(1)' } })).status).toBe(400);
      expect((await api('PUT', '/site-contents/brand-story', { token: admin(), body: { ...story, body: '' } })).status).toBe(400);
    });
  });

  describe('Combo / set quà', () => {
    it('admin tạo combo kèm món; khách thấy món bên trong và lọc filter[isCombo]=true', async () => {
      const t = admin();
      const cat = await dbCategory();
      const a = await dbProduct({ categoryId: cat.id });
      const b = await dbProduct({ categoryId: cat.id });
      const created = await api('POST', '/products', { token: t, body: { name: `IT combo ${rand(5)}`, price: 150000, categoryId: cat.id, isCombo: true, comboItems: [{ productId: b.id, quantity: 2 }, { productId: a.id, quantity: 1 }] } });
      expect(created.status).toBe(201);
      const combo = created.body.data;
      expect(combo.isCombo).toBe(true);
      expect(combo.comboItems.map((i: any) => [i.productId, i.quantity])).toEqual([[b.id, 2], [a.id, 1]]); // giữ thứ tự gửi lên

      const pub = (await api('GET', `/public/products/${combo.slug}`)).body.data;
      expect(pub.isCombo).toBe(true);
      expect(pub.comboItems[0]).toMatchObject({ productId: b.id, quantity: 2, slug: b.slug });
      const comboIds = ((await api('GET', '/public/products?filter[isCombo]=true&pageSize=100')).body.data as any[]).map((p) => p.id);
      expect(comboIds).toContain(combo.id);
      expect(comboIds).not.toContain(a.id);

      // Món bị ẩn: khách vẫn thấy tên nhưng không có slug (không dẫn tới trang 404).
      await api('PATCH', `/products/${a.id}`, { token: t, body: { isVisible: false } });
      expect((await api('GET', `/public/products/${combo.slug}`)).body.data.comboItems[1].slug).toBeNull();

      // Sửa: gửi danh sách là thay toàn bộ; không gửi thì giữ nguyên.
      const kept = await api('PATCH', `/products/${combo.id}`, { token: t, body: { price: 140000 } });
      expect(kept.body.data.comboItems).toHaveLength(2);
      const replaced = await api('PATCH', `/products/${combo.id}`, { token: t, body: { comboItems: [{ productId: a.id, quantity: 3 }] } });
      expect(replaced.body.data.comboItems.map((i: any) => [i.productId, i.quantity])).toEqual([[a.id, 3]]);
      // Tắt combo thì danh sách món bị xóa.
      const off = await api('PATCH', `/products/${combo.id}`, { token: t, body: { isCombo: false } });
      expect(off.body.data).toMatchObject({ isCombo: false, comboItems: [] });
    });

    it('từ chối combo sai: trùng món, chứa chính nó, lồng combo, sản phẩm thường có món; combo không món thì được', async () => {
      const t = admin();
      const cat = await dbCategory();
      const a = await dbProduct({ categoryId: cat.id });
      const name = () => `IT combo lỗi ${rand(5)}`;
      const post = (body: object) => api('POST', '/products', { token: t, body: { name: name(), price: 1000, categoryId: cat.id, ...body } });
      expect((await post({ isCombo: true })).status).toBe(201);
      expect((await post({ isCombo: true, comboItems: [] })).status).toBe(201);
      expect((await post({ isCombo: true, comboItems: [{ productId: a.id, quantity: 1 }, { productId: a.id, quantity: 2 }] })).status).toBe(400);
      expect((await post({ isCombo: true, comboItems: [{ productId: a.id, quantity: 0 }] })).status).toBe(400);
      expect((await post({ comboItems: [{ productId: a.id, quantity: 1 }] })).status).toBe(400);
      expect((await post({ isCombo: true, comboItems: [{ productId: '0190a000-0000-7000-8000-000000000000', quantity: 1 }] })).status).toBe(400);

      const combo = (await post({ isCombo: true, comboItems: [{ productId: a.id, quantity: 1 }] })).body.data;
      expect((await post({ isCombo: true, comboItems: [{ productId: combo.id, quantity: 1 }] })).status).toBe(400); // lồng combo
      expect((await api('PATCH', `/products/${combo.id}`, { token: t, body: { comboItems: [{ productId: combo.id, quantity: 1 }] } })).status).toBe(400);
      // Món đang nằm trong combo thì không thể thành combo.
      const b = await dbProduct({ categoryId: cat.id });
      expect((await api('PATCH', `/products/${a.id}`, { token: t, body: { isCombo: true, comboItems: [{ productId: b.id, quantity: 1 }] } })).status).toBe(400);
    });
  });

  describe('Sản phẩm nổi bật', () => {
    it('admin tick nổi bật; khách lọc filter[isFeatured]=true chỉ thấy sản phẩm nổi bật đang bán', async () => {
      const t = admin();
      const cat = await dbCategory();
      const created = await api('POST', '/products', { token: t, body: { name: `IT nổi bật ${rand(5)}`, price: 10000, categoryId: cat.id, isFeatured: true } });
      expect(created.status).toBe(201);
      expect(created.body.data.isFeatured).toBe(true);
      const plain = await dbProduct({ categoryId: cat.id });
      const hidden = await api('POST', '/products', { token: t, body: { name: `IT nổi bật ẩn ${rand(5)}`, price: 10000, categoryId: cat.id, isFeatured: true, isVisible: false } });
      const featuredIds = async () => ((await api('GET', '/public/products?filter[isFeatured]=true&pageSize=100')).body.data as any[]).map((p) => p.id);

      let ids = await featuredIds();
      expect(ids).toContain(created.body.data.id);
      expect(ids).not.toContain(plain.id);
      expect(ids).not.toContain(hidden.body.data.id); // đang ẩn thì không hiện dù nổi bật
      expect((await api('GET', `/public/products/${created.body.data.slug}`)).body.data).not.toHaveProperty('isFeatured');

      // Sửa: bật cho sản phẩm thường, tắt cho sản phẩm đang nổi bật.
      expect((await api('PATCH', `/products/${plain.id}`, { token: t, body: { isFeatured: true } })).body.data.isFeatured).toBe(true);
      expect((await api('PATCH', `/products/${created.body.data.id}`, { token: t, body: { isFeatured: false } })).body.data.isFeatured).toBe(false);
      ids = await featuredIds();
      expect(ids).toContain(plain.id);
      expect(ids).not.toContain(created.body.data.id);
      // Admin lọc được; sản phẩm tạo mới mặc định không nổi bật.
      expect(((await api('GET', `/products?filter[isFeatured]=true&filter[categoryId]=${cat.id}`, { token: t })).body.data as any[]).map((p) => p.id).sort()).toEqual([hidden.body.data.id, plain.id].sort());
      const normal = await api('POST', '/products', { token: t, body: { name: `IT thường ${rand(5)}`, price: 10000, categoryId: cat.id } });
      expect(normal.body.data.isFeatured).toBe(false);
      expect((await api('PATCH', `/products/${plain.id}`, { token: t, body: { isFeatured: 'có' } })).status).toBe(400);
    });
  });

  describe('Dải dọc hai bên (site-contents/side-rails)', () => {
    // Database Docker dùng chung: giữ bản đang có rồi trả lại như cũ.
    let original: { value: unknown } | null = null;
    beforeAll(async () => { original = await prisma.siteContent.findUnique({ where: { key: 'home.side_rails' } }); });
    afterAll(async () => {
      await prisma.siteContent.deleteMany({ where: { key: 'home.side_rails' } });
      if (original) await prisma.siteContent.create({ data: { key: 'home.side_rails', value: original.value as object } });
    });
    const rail = { isVisible: true, title: 'IT chăm sóc', body: null, imageUrl: null, ctaLabel: 'Gọi', ctaUrl: 'tel:0868506166', links: [{ label: 'Tra cứu đơn', url: '/orders' }] };

    it('chưa lưu thì configured:false; admin lưu xong khách thấy đúng nội dung', async () => {
      await prisma.siteContent.deleteMany({ where: { key: 'home.side_rails' } });
      expect((await api('GET', '/public/site-contents/side-rails')).body.data).toEqual({ configured: false });
      const body = { left: rail, right: { ...rail, title: 'IT CTV', ctaUrl: '/affiliate', links: [], isVisible: false } };
      const saved = await api('PUT', '/site-contents/side-rails', { token: admin(), body });
      expect(saved.status).toBe(200);
      expect(saved.body.data.value).toEqual(body);
      expect((await api('GET', '/public/site-contents/side-rails')).body.data).toEqual({ ...body, configured: true });
      expect((await api('GET', '/site-contents/side-rails', { token: admin() })).body.data.value).toEqual(body);
    });

    it('chặn: không phải ADMIN; lỗi báo theo đường dẫn', async () => {
      const body = { left: rail, right: rail };
      expect((await api('PUT', '/site-contents/side-rails', { body })).status).toBe(401);
      expect((await api('PUT', '/site-contents/side-rails', { token: token('AFFILIATE'), body })).status).toBe(403);
      const bad = await api('PUT', '/site-contents/side-rails', { token: admin(), body: { left: rail, right: { ...rail, links: [{ label: 'x', url: 'javascript:alert(1)' }] } } });
      expect(bad.status).toBe(400);
      expect(JSON.stringify(bad.body)).toContain('right.links.0.url');
    });
  });

  describe('tìm kiếm sản phẩm không phân biệt dấu', () => {
    const mk = async (name: string, over: { description?: string; sku?: string; unit?: string; visible?: boolean; categoryId?: string } = {}) => {
      // Slug và SKU cũng được tìm: chỉ dùng chữ số để chuỗi ngẫu nhiên không tình cờ chứa từ đang tìm (vd "bo" trong "k3bo9x").
      const key = String(Math.floor(Math.random() * 1e12)).padStart(12, '0');
      const categoryId = over.categoryId ?? (await dbCategory()).id;
      const fields = { name, slug: `it-${key}`, sku: over.sku ?? `IT-${key}`, unit: over.unit ?? null, description: over.description ?? null };
      // Ghi thẳng vào database nên tự tính search_text như service (MariaDB không có trigger).
      return prisma.product.create({
        data: { categoryId, ...fields, searchText: productSearchText(fields), price: 100_000n, stockQuantity: 5, isVisible: over.visible ?? true },
      });
    };
    // Mã riêng cho mỗi test: chỉ chữ số, để mã ngẫu nhiên không tình cờ chứa từ đang tìm (vd "sboib" chứa "bo" làm "Cá lóc" khớp "Bò").
    const numKey = () => String(Math.floor(Math.random() * 1e9)).padStart(9, '0');
    const ids = async (q: string, path = '/public/products', token?: string) =>
      ((await api('GET', `${path}?q=${encodeURIComponent(q)}`, { token })).body.data as Array<{ id: string }>).map((x) => x.id);

    it('gõ không dấu, hoa thường hoặc đảo từ đều ra sản phẩm có dấu', async () => {
      const key = numKey();
      const p = await mk(`IT Bò xuyên tiêu ${key}`, { description: 'Đặc sản vùng cao, thịt khô giòn' });
      const other = await mk(`IT Cá lóc khô ${key}`);
      for (const q of [`bo xuyen tieu ${key}`, `BÒ XUYÊN TIÊU ${key}`, `tieu xuyen bo ${key}`, `Bò ${key}`, `xuyen ${key}`, `dac san vung cao ${key}`, `dac san ${key}`]) {
        const found = await ids(q);
        expect(found, q).toContain(p.id); // các từ có thể nằm ở tên hoặc mô tả
        expect(found, q).not.toContain(other.id);
      }
      // tìm theo mô tả (đã bỏ dấu)
      expect(await ids('dac san vung cao thit kho')).toContain(p.id);
      expect(await ids(`zzzqq ${key}`)).toEqual([]);
    });

    it('ô tìm có đ, ơ, ư, ê... vẫn ra đúng', async () => {
      const key = numKey();
      const p = await mk(`IT Đường thốt nốt ${key}`, { unit: 'hộp 500g' });
      for (const q of [`duong thot not ${key}`, `Đường ${key}`, `thốt nốt ${key}`, `hop 500g ${key}`]) expect(await ids(q), q).toContain(p.id);
    });

    it('cột search_text trong database khớp hàm foldVietnamese ở mọi chữ cái tiếng Việt (hoa và thường)', async () => {
      const letters = 'aàáạảãâầấậẩẫăằắặẳẵeèéẹẻẽêềếệểễiìíịỉĩoòóọỏõôồốộổỗơờớợởỡuùúụủũưừứựửữyỳýỵỷỹđ';
      const all = `${letters} ${letters.toUpperCase()}`;
      const p = await mk(`IT ${all} ${rand(4)}`, { description: all, unit: all });
      const rows = await prisma.$queryRawUnsafe<Array<{ search_text: string }>>(`SELECT search_text FROM products WHERE id = ?`, p.id);
      const expected = foldVietnamese([p.name, p.sku, p.slug, p.unit, p.description].filter(Boolean).join(' '));
      expect(rows[0].search_text).toBe(expected);
      expect(rows[0].search_text).toMatch(/^[\x20-\x7e]+$/); // chỉ còn ký tự ASCII
    });

    it('đổi tên, mô tả thì chỉ mục theo kịp; admin tìm theo SKU và mã không dấu', async () => {
      const t = admin();
      const key = numKey();
      const cat = await dbCategory();
      const created = await api('POST', '/products', { token: t, body: { categoryId: cat.id, name: `IT Mắm tôm ${key}`, description: 'Gốm Bát Tràng', price: 50_000, stockQuantity: 3, sku: `IT-MAM-${key}`.toUpperCase() } });
      expect(created.status).toBe(201);
      const id = created.body.data.id;
      expect(await ids(`mam tom ${key}`, '/products', t)).toContain(id);
      expect(await ids(`gom bat trang ${key}`, '/products', t)).toContain(id);
      expect(await ids(`it-mam-${key}`, '/products', t)).toContain(id); // SKU
      await api('PATCH', `/products/${id}`, { token: t, body: { name: `IT Nước mắm ${key}`, description: 'Chai thủy tinh' } });
      expect(await ids(`gom bat trang ${key}`, '/products', t)).not.toContain(id); // mô tả cũ không còn trong chỉ mục
      expect(await ids(`nuoc mam ${key}`, '/products', t)).toContain(id);
      expect(await ids(`thuy tinh ${key}`, '/products', t)).toContain(id);
      // phản hồi không lộ cột nội bộ
      expect(Object.keys((await api('GET', `/products/${id}`, { token: t })).body.data)).not.toContain('searchText');
    });

    it('khách chỉ tìm thấy sản phẩm đang bán, không lộ cột tìm kiếm', async () => {
      const key = numKey();
      const shown = await mk(`IT Trà sen ${key}`);
      const hidden = await mk(`IT Trà sen ẩn ${key}`, { visible: false });
      const r = await api('GET', `/public/products?q=${encodeURIComponent(`tra sen ${key}`)}`);
      const got = (r.body.data as Array<{ id: string }>).map((x) => x.id);
      expect(got).toContain(shown.id);
      expect(got).not.toContain(hidden.id);
      expect(Object.keys(r.body.data[0])).not.toContain('searchText');
    });
  });

  describe('sitemap.xml và robots.txt', () => {
    const raw = async (path: string) => { const r = await fetch(`${base}${path}`); return { status: r.status, type: r.headers.get('content-type') ?? '', text: await r.text() }; };

    it('sitemap chỉ liệt kê trang khách thấy được, địa chỉ tuyệt đối theo PUBLIC_BASE_URL, không cần đăng nhập', async () => {
      const cat = await dbCategory();
      const shown = await dbProduct({ categoryId: cat.id });
      const hidden = await dbProduct({ categoryId: cat.id, visible: false });
      const deleted = await dbProduct({ categoryId: cat.id, deleted: true });
      const offCat = await dbCategory({ isActive: false });
      const inOffCat = await dbProduct({ categoryId: offCat.id });
      const t = admin();
      const live = await api('POST', '/articles', { token: t, body: { title: `IT bài sitemap ${rand(4)}`, category: 'Tin', excerpt: 'x', coverImageUrl: 'https://cdn.example.com/c.png', body: 'x', isPublished: true } });
      const draft = await api('POST', '/articles', { token: t, body: { title: `IT bài nháp sitemap ${rand(4)}`, category: 'Tin', excerpt: 'x', coverImageUrl: 'https://cdn.example.com/c.png', body: 'x' } });
      const r = await raw('/public/seo/sitemap.xml');
      expect(r.status).toBe(200);
      expect(r.type).toContain('application/xml');
      expect(r.text).toContain('<loc>https://shop.example.vn/</loc>');
      expect(r.text).toContain('<loc>https://shop.example.vn/news</loc>');
      expect(r.text).toContain(`<loc>https://shop.example.vn/categories/${cat.slug}</loc>`);
      expect(r.text).toContain(`<loc>https://shop.example.vn/products/${shown.slug}</loc>`);
      expect(r.text).toContain(`<loc>https://shop.example.vn/news/${live.body.data.slug}</loc>`);
      for (const slug of [hidden.slug, deleted.slug, inOffCat.slug, offCat.slug, draft.body.data.slug]) expect(r.text, slug).not.toContain(slug);
      await prisma.$executeRawUnsafe(`DELETE FROM articles WHERE title LIKE 'IT bài %'`);
    });

    it('robots.txt là văn bản thuần, chặn khu riêng tư và trỏ tới sitemap', async () => {
      const r = await raw('/public/seo/robots.txt');
      expect(r.status).toBe(200);
      expect(r.type).toContain('text/plain');
      expect(r.text).toContain('Disallow: /admin');
      expect(r.text).toContain('Sitemap: https://shop.example.vn/sitemap.xml');
    });

    it('trang xem trước cho bot chia sẻ: sản phẩm (cả qua link CTV), sản phẩm ẩn thì dùng thẻ mặc định', async () => {
      const p = await dbProduct({ price: 120_000 });
      await prisma.product.update({ where: { id: p.id }, data: { imageUrl: '/api/public/uploads/it-share.webp' } });
      const hidden = await dbProduct({ visible: false });

      const r = await raw(`/public/seo/share?path=/products/${p.slug}`);
      expect(r.status).toBe(200);
      expect(r.type).toContain('text/html');
      expect(r.text).toContain(`<meta property="og:title" content="${p.name} | Phúc Vị Foods">`);
      expect(r.text).toContain('<meta property="og:description" content="Mua ' + p.name + ' (hộp 500g) giá 120.000₫, giao tận nhà.');
      expect(r.text).toContain('<meta property="og:image" content="https://shop.example.vn/api/public/uploads/it-share.webp">');
      expect(r.text).toContain('<meta property="og:type" content="product">');
      expect(r.text).toContain(`<meta property="og:url" content="https://shop.example.vn/products/${p.slug}">`);

      // Link CTV: nội dung của sản phẩm đích, og:url giữ nguyên link giới thiệu.
      const ref = await raw(`/public/seo/share?path=/r/abc123&to=/products/${p.slug}&c=zalo`);
      expect(ref.text).toContain(`<meta property="og:title" content="${p.name} | Phúc Vị Foods">`);
      expect(ref.text).toContain(`<meta property="og:url" content="https://shop.example.vn/r/abc123?to=%2Fproducts%2F${p.slug}&amp;c=zalo">`);

      const h = await raw(`/public/seo/share?path=/products/${hidden.slug}`);
      expect(h.text).toContain('<meta property="og:title" content="Phúc Vị Foods - Hương Vị Của Hạnh Phúc">');
      expect(h.text).not.toContain(hidden.name);
      expect((await raw('/public/seo/share?path=javascript:alert(1)')).text).toContain('<meta property="og:url" content="https://shop.example.vn/">');
    });
  });

  describe('Video trang chủ', () => {
    const mk = (over: Record<string, unknown> = {}) => ({ title: `IT video ${rand(5)}`, videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', ...over });
    const cleanup = async () => { await prisma.$executeRawUnsafe(`DELETE FROM videos WHERE title LIKE 'IT video %'`); };

    it('admin tạo, sửa, xóa; khách chỉ thấy video đang bật, đúng thứ tự', async () => {
      await cleanup();
      const t = admin();
      const key = rand(4);
      const a = await api('POST', '/videos', { token: t, body: mk({ title: `IT video ${key} B`, sortOrder: 2, videoUrl: 'https://youtu.be/dQw4w9WgXcQ?t=5' }) });
      const b = await api('POST', '/videos', { token: t, body: mk({ title: `IT video ${key} A`, sortOrder: 1, videoUrl: 'https://cdn.example.com/clip.mp4', thumbnailUrl: 'https://cdn.example.com/clip.jpg' }) });
      const off = await api('POST', '/videos', { token: t, body: mk({ title: `IT video ${key} tắt`, isActive: false }) });
      for (const r of [a, b, off]) expect(r.status).toBe(201);
      const mine = (list: any[]) => list.filter((v) => v.title.startsWith(`IT video ${key}`));
      let pub = (await api('GET', '/public/videos')).body.data;
      expect(mine(pub).map((v: any) => v.title)).toEqual([`IT video ${key} A`, `IT video ${key} B`]);
      expect(Object.keys(pub[0]).sort()).toEqual(['id', 'thumbnailUrl', 'title', 'videoUrl']);
      expect(mine(pub).find((v: any) => v.title.endsWith('A'))).toMatchObject({ videoUrl: 'https://cdn.example.com/clip.mp4', thumbnailUrl: 'https://cdn.example.com/clip.jpg' });
      expect((await api('PATCH', `/videos/${b.body.data.id}`, { token: t, body: { thumbnailUrl: null } })).body.data.thumbnailUrl).toBeNull();
      expect((await api('PATCH', `/videos/${off.body.data.id}`, { token: t, body: { isActive: true } })).body.data.isActive).toBe(true);
      pub = (await api('GET', '/public/videos')).body.data;
      expect(mine(pub)).toHaveLength(3);
      expect((await api('DELETE', `/videos/${b.body.data.id}`, { token: t })).status).toBe(200);
      expect((await api('GET', `/videos/${b.body.data.id}`, { token: t })).status).toBe(404);
      await cleanup();
    });

    it('video gắn sản phẩm: hiện ở trang sản phẩm đó; tắt "hiện ở trang chủ" thì trang chủ không có', async () => {
      await cleanup();
      const t = admin();
      const key = rand(4);
      const p1 = await dbProduct();
      const p2 = await dbProduct();
      const v = await api('POST', '/videos', { token: t, body: mk({ title: `IT video ${key} SP`, productIds: [p1.id, p1.id], showOnHome: false }) });
      expect(v.status).toBe(201);
      expect(v.body.data).toMatchObject({ productIds: [p1.id], showOnHome: false }); // bỏ trùng
      const mine = (list: any[]) => list.filter((x) => x.title.startsWith(`IT video ${key}`)).map((x) => x.title);
      expect(mine((await api('GET', `/public/videos?productId=${p1.id}`)).body.data)).toEqual([`IT video ${key} SP`]);
      expect(mine((await api('GET', `/public/videos?productId=${p2.id}`)).body.data)).toEqual([]);
      expect(mine((await api('GET', '/public/videos')).body.data)).toEqual([]); // không hiện ở trang chủ
      await api('PATCH', `/videos/${v.body.data.id}`, { token: t, body: { productIds: [p2.id], showOnHome: true } });
      expect(mine((await api('GET', `/public/videos?productId=${p1.id}`)).body.data)).toEqual([]);
      expect(mine((await api('GET', `/public/videos?productId=${p2.id}`)).body.data)).toEqual([`IT video ${key} SP`]);
      expect(mine((await api('GET', '/public/videos')).body.data)).toEqual([`IT video ${key} SP`]);
      // Link video dán trong form sản phẩm: lưu theo thứ tự, bỏ trùng, khách thấy ở API sản phẩm.
      const yt = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
      const pv = await api('PATCH', `/products/${p1.id}`, { token: t, body: { videoUrls: [yt, 'https://cdn.example.com/a.mp4', yt] } });
      expect(pv.status).toBe(200);
      expect(pv.body.data.videoUrls).toEqual([yt, 'https://cdn.example.com/a.mp4']);
      expect((await api('GET', `/public/products/${p1.slug}`)).body.data.videoUrls).toEqual([yt, 'https://cdn.example.com/a.mp4']);
      // Giảm theo số lượng: lưu sắp tăng dần, khách xem được; bậc sau giảm ít hơn thì 400
      const qd = await api('PATCH', `/products/${p1.id}`, { token: t, body: { quantityDiscounts: [{ minQuantity: 5, percent: 15 }, { minQuantity: 3, percent: 10 }] } });
      expect(qd.body.data.quantityDiscounts).toEqual([{ minQuantity: 3, percent: 10 }, { minQuantity: 5, percent: 15 }]);
      expect((await api('GET', `/public/products/${p1.slug}`)).body.data.quantityDiscounts).toEqual([{ minQuantity: 3, percent: 10 }, { minQuantity: 5, percent: 15 }]);
      expect((await api('PATCH', `/products/${p1.id}`, { token: t, body: { quantityDiscounts: [{ minQuantity: 3, percent: 10 }, { minQuantity: 5, percent: 8 }] } })).status).toBe(400);
      expect((await api('PATCH', `/products/${p1.id}`, { token: t, body: { quantityDiscounts: [{ minQuantity: 1, percent: 10 }] } })).status).toBe(400);
      // Chặn: sản phẩm không tồn tại, productId sai định dạng.
      const bad = await api('POST', '/videos', { token: t, body: mk({ productIds: ['01930000-0000-7000-8000-00000000dead'] }) });
      expect(bad.status).toBe(400);
      expect(JSON.stringify(bad.body)).toContain('productIds');
      expect((await api('GET', '/public/videos?productId=abc')).status).toBe(400);
      await cleanup();
    });

    it('chặn: không đăng nhập, không phải ADMIN, link không hợp lệ', async () => {
      expect((await api('POST', '/videos', { body: mk() })).status).toBe(401);
      expect((await api('POST', '/videos', { token: token('AFFILIATE'), body: mk() })).status).toBe(403);
      const t = admin();
      const bad: Array<Record<string, unknown>> = [
        { title: '' }, { title: 'x'.repeat(101) }, { videoUrl: 'javascript:alert(1)' }, { videoUrl: 'ftp://example.com/a.mp4' }, { videoUrl: 'khong phai link' }, { videoUrl: undefined },
        { thumbnailUrl: 'javascript:alert(1)' }, { sortOrder: -1 },
      ];
      for (const patch of bad) expect((await api('POST', '/videos', { token: t, body: mk(patch) })).status, JSON.stringify(patch)).toBe(400);
      await cleanup();
    });
  });

  describe('KOL/KOC trang chủ', () => {
    const mk = (over: Record<string, unknown> = {}) => ({ name: `IT creator ${rand(5)}`, kind: 'KOC', imageUrl: 'https://cdn.example.com/p.jpg', ...over });
    const cleanup = async () => { await prisma.$executeRawUnsafe(`DELETE FROM creators WHERE name LIKE 'IT creator %'`); };

    it('admin tạo, sửa, xóa; khách chỉ thấy thẻ đang bật, đúng thứ tự, không lộ trường quản trị', async () => {
      await cleanup();
      const t = admin();
      const key = rand(4);
      const a = await api('POST', '/creators', { token: t, body: mk({ name: `IT creator ${key} B`, kind: 'KOL', sortOrder: 2, headline: 'Review khô cá lóc', linkUrl: 'https://youtube.com/watch?v=x' }) });
      const b = await api('POST', '/creators', { token: t, body: mk({ name: `IT creator ${key} A`, sortOrder: 1, linkUrl: '/san-pham/kho-ca' }) });
      const off = await api('POST', '/creators', { token: t, body: mk({ name: `IT creator ${key} tắt`, isActive: false }) });
      for (const r of [a, b, off]) expect(r.status).toBe(201);
      expect(a.body.data).toMatchObject({ kind: 'KOL', headline: 'Review khô cá lóc', sortOrder: 2, isActive: true });

      const mine = (list: any[]) => list.filter((c) => c.name.startsWith(`IT creator ${key}`));
      let pub = (await api('GET', '/public/creators')).body.data;
      expect(mine(pub).map((c: any) => c.name)).toEqual([`IT creator ${key} A`, `IT creator ${key} B`]);
      expect(Object.keys(pub[0]).sort()).toEqual(['headline', 'id', 'imageUrl', 'kind', 'linkUrl', 'name']);

      // sửa: bật thẻ tắt, đổi loại, gỡ liên kết và câu giới thiệu
      expect((await api('PATCH', `/creators/${off.body.data.id}`, { token: t, body: { isActive: true, kind: 'KOL' } })).body.data).toMatchObject({ isActive: true, kind: 'KOL' });
      const cleared = await api('PATCH', `/creators/${a.body.data.id}`, { token: t, body: { linkUrl: null, headline: '' } });
      expect(cleared.body.data).toMatchObject({ linkUrl: null, headline: null });
      pub = (await api('GET', '/public/creators')).body.data;
      expect(mine(pub)).toHaveLength(3);

      // lọc, tìm, xóa
      expect((await api('GET', `/creators?filter[kind]=KOL&q=${key}`, { token: t })).body.data).toHaveLength(2);
      expect((await api('DELETE', `/creators/${b.body.data.id}`, { token: t })).status).toBe(200);
      expect((await api('GET', `/creators/${b.body.data.id}`, { token: t })).status).toBe(404);
      await cleanup();
    });

    it('chặn: không đăng nhập, không phải ADMIN, dữ liệu sai', async () => {
      expect((await api('POST', '/creators', { body: mk() })).status).toBe(401);
      expect((await api('POST', '/creators', { token: token('AFFILIATE'), body: mk() })).status).toBe(403);
      const t = admin();
      const bad: Array<Record<string, unknown>> = [
        { kind: 'INFLUENCER' }, { name: '' }, { name: 'x'.repeat(61) }, { imageUrl: 'javascript:alert(1)' }, { imageUrl: undefined },
        { linkUrl: 'javascript:alert(1)' }, { linkUrl: '//evil.example' }, { headline: 'x'.repeat(161) }, { sortOrder: -1 },
      ];
      for (const patch of bad) expect((await api('POST', '/creators', { token: t, body: mk(patch) })).status, JSON.stringify(patch)).toBe(400);
      await cleanup();
    });

    it('khách chỉ nhận tối đa 12 thẻ', async () => {
      await cleanup();
      const t = admin();
      for (let i = 0; i < 14; i++) await api('POST', '/creators', { token: t, body: mk({ sortOrder: i }) });
      expect((await api('GET', '/public/creators')).body.data.length).toBeLessThanOrEqual(12);
      await cleanup();
    });
  });

  describe('banner trang chủ', () => {
    const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 3)]);
    const mk = (over: Record<string, unknown> = {}) => ({ title: `IT banner ${rand(5)}`, imageUrl: 'https://cdn.example.com/b.jpg', slot: 'MAIN', ...over });
    const cleanup = async () => { await prisma.$executeRawUnsafe(`DELETE FROM banners WHERE title LIKE 'IT banner %'`); };

    it('admin tạo, sửa, xóa banner; khách chỉ thấy banner bật, trong lịch, chia theo vị trí và đúng thứ tự', async () => {
      await cleanup();
      const t = admin();
      const key = rand(4);
      const m1 = await api('POST', '/banners', { token: t, body: mk({ title: `IT banner ${key} chính 2`, sortOrder: 2, linkUrl: '/san-pham/kho-ca' }) });
      const m0 = await api('POST', '/banners', { token: t, body: mk({ title: `IT banner ${key} chính 1`, sortOrder: 1 }) });
      const side = await api('POST', '/banners', { token: t, body: mk({ title: `IT banner ${key} phải`, slot: 'SIDE', linkUrl: 'https://shop.example.vn/khuyen-mai' }) });
      const off = await api('POST', '/banners', { token: t, body: mk({ title: `IT banner ${key} tắt`, isActive: false }) });
      const future = await api('POST', '/banners', { token: t, body: mk({ title: `IT banner ${key} chưa tới`, startsAt: new Date(Date.now() + 86_400_000).toISOString() }) });
      const past = await api('POST', '/banners', { token: t, body: mk({ title: `IT banner ${key} hết hạn`, endsAt: new Date(Date.now() - 1000).toISOString() }) });
      for (const r of [m1, m0, side, off, future, past]) expect(r.status).toBe(201);
      expect(m1.body.data).toMatchObject({ slot: 'MAIN', sortOrder: 2, isActive: true, linkUrl: '/san-pham/kho-ca' });

      const pub = (await api('GET', '/public/banners')).body.data;
      const mine = (list: any[]) => list.filter((b) => b.title.startsWith(`IT banner ${key}`)).map((b) => b.title);
      expect(mine(pub.main)).toEqual([`IT banner ${key} chính 1`, `IT banner ${key} chính 2`]); // đúng thứ tự, không có tắt/chưa tới/hết hạn
      expect(mine(pub.side)).toEqual([`IT banner ${key} phải`]);
      expect(Object.keys(pub.main[0]).sort()).toEqual(['id', 'imageUrl', 'linkUrl', 'title']); // khách không thấy trường quản trị

      // sửa: tắt rồi bật, đổi vị trí, gỡ liên kết, đặt lịch
      expect((await api('PATCH', `/banners/${m0.body.data.id}`, { token: t, body: { isActive: false } })).body.data.isActive).toBe(false);
      expect(mine((await api('GET', '/public/banners')).body.data.main)).toEqual([`IT banner ${key} chính 2`]);
      const moved = await api('PATCH', `/banners/${m1.body.data.id}`, { token: t, body: { slot: 'SIDE', linkUrl: null } });
      expect(moved.body.data).toMatchObject({ slot: 'SIDE', linkUrl: null });
      const sched = await api('PATCH', `/banners/${off.body.data.id}`, { token: t, body: { isActive: true, startsAt: null, endsAt: new Date(Date.now() + 3_600_000).toISOString() } });
      expect(sched.status).toBe(200);
      expect(mine((await api('GET', '/public/banners')).body.data.main)).toEqual([`IT banner ${key} tắt`]);

      // lọc và xóa
      expect((await api('GET', `/banners?filter[slot]=SIDE&q=${key}`, { token: t })).body.data).toHaveLength(2);
      expect((await api('DELETE', `/banners/${side.body.data.id}`, { token: t })).status).toBe(200);
      expect((await api('GET', `/banners/${side.body.data.id}`, { token: t })).status).toBe(404);
      await cleanup();
    });

    it('chặn: không đăng nhập, không phải ADMIN, dữ liệu sai (vị trí, ảnh, liên kết nguy hiểm, lịch ngược)', async () => {
      expect((await api('POST', '/banners', { body: mk() })).status).toBe(401);
      expect((await api('POST', '/banners', { token: token('AFFILIATE'), body: mk() })).status).toBe(403);
      expect((await api('GET', '/banners', { token: token('AFFILIATE') })).status).toBe(403);
      const t = admin();
      const bad: Array<Record<string, unknown>> = [
        { slot: 'GIUA' }, { imageUrl: 'javascript:alert(1)' }, { imageUrl: '/etc/passwd' }, { title: '' }, { imageUrl: undefined },
        { linkUrl: 'javascript:alert(1)' }, { linkUrl: '//evil.example/x' }, { linkUrl: 'khong-co-gach' }, { linkUrl: '/a b' },
        { sortOrder: -1 }, { startsAt: 'hom-qua' },
        { startsAt: '2026-12-02T00:00:00Z', endsAt: '2026-12-01T00:00:00Z' },
      ];
      for (const patch of bad) expect((await api('POST', '/banners', { token: t, body: mk(patch) })).status, JSON.stringify(patch)).toBe(400);
      const ok = await api('POST', '/banners', { token: t, body: mk() });
      expect((await api('PATCH', `/banners/${ok.body.data.id}`, { token: t, body: { endsAt: '2000-01-01T00:00:00Z', startsAt: '2026-01-01T00:00:00Z' } })).status).toBe(400);
      await cleanup();
    });

    it('ảnh banner có thể là ảnh đã tải lên hệ thống', async () => {
      const up = await fetch(`${base}/products/images`, { method: 'POST', headers: { 'content-type': 'image/png', authorization: `Bearer ${admin()}` }, body: new Uint8Array(PNG) });
      const url = ((await up.json()) as any).data.url as string;
      const r = await api('POST', '/banners', { token: admin(), body: mk({ imageUrl: url }) });
      expect(r.status).toBe(201);
      expect(r.body.data.imageUrl).toBe(url);
      await cleanup();
    });
  });

  describe('ảnh sản phẩm tải lên', () => {
    const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 7)]);
    const upload = async (body: Buffer | string, contentType: string | null, token?: string) => {
      const res = await fetch(`${base}/products/images`, {
        method: 'POST',
        headers: { ...(contentType ? { 'content-type': contentType } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: typeof body === 'string' ? body : new Uint8Array(body),
      });
      return { status: res.status, body: (await res.json()) as any };
    };

    it('admin tải ảnh PNG lên: trả đường dẫn công khai; mở được, đúng loại, cache lâu, không cho đoán loại', async () => {
      const r = await upload(PNG, 'image/png', admin());
      expect(r.status).toBe(201);
      expect(r.body.data.url).toMatch(/^\/api\/public\/uploads\/[0-9a-f-]{36}\.png$/);
      expect(r.body.data).toMatchObject({ size: PNG.length, contentType: 'image/png' });
      const name = r.body.data.url.split('/').pop();
      expect(readdirSync(UPLOAD_DIR)).toContain(name);

      const got = await fetch(`${base}/public/uploads/${name}`); // công khai, không cần token
      expect(got.status).toBe(200);
      expect(got.headers.get('content-type')).toBe('image/png');
      expect(got.headers.get('cache-control')).toContain('immutable');
      expect(got.headers.get('x-content-type-options')).toBe('nosniff');
      expect(Buffer.from(await got.arrayBuffer()).equals(PNG)).toBe(true);
    });

    it('từ chối: không đăng nhập, không phải ADMIN, loại không hỗ trợ, nội dung giả ảnh, rỗng, quá lớn', async () => {
      expect((await upload(PNG, 'image/png')).status).toBe(401);
      expect((await upload(PNG, 'image/png', token('AFFILIATE'))).status).toBe(403);
      expect((await upload(PNG, 'application/json', admin())).status).toBe(400);
      expect((await upload(PNG, null, admin())).status).toBe(400);
      expect((await upload('<svg onload="alert(1)"></svg>', 'image/png', admin())).status).toBe(400); // khai PNG nhưng không phải
      expect((await upload(PNG, 'image/jpeg', admin())).status).toBe(400); // khai JPEG nhưng là PNG
      expect((await upload(Buffer.alloc(0), 'image/png', admin())).status).toBe(400);
      const big = await upload(Buffer.concat([PNG, Buffer.alloc(1_048_576)]), 'image/png', admin());
      expect(big.status).toBe(400);
      expect(big.body.error.message).toBeDefined();
    });

    it('phục vụ ảnh: tên lạ, thoát thư mục, ảnh không có đều 404', async () => {
      for (const name of ['abc.png', '..%2F..%2Fetc%2Fpasswd', '0190f4a2-7b3c-7d1e-9a2b-3c4d5e6f7a8b.png', '0190f4a2-7b3c-7d1e-9a2b-3c4d5e6f7a8b.svg']) {
        expect((await fetch(`${base}/public/uploads/${name}`)).status, name).toBe(404);
      }
    });

    it('sản phẩm dùng ảnh đã tải lên làm imageUrl; đường dẫn tương đối tùy ý bị từ chối', async () => {
      const t = admin();
      const url = (await upload(PNG, 'image/png', t)).body.data.url as string;
      const key = rand(5);
      const ok = await api('POST', '/products', { token: t, body: { name: `IT ${key} Có ảnh`, price: 10_000, stockQuantity: 1, imageUrl: url } });
      expect(ok.status).toBe(201);
      expect(ok.body.data.imageUrl).toBe(url);
      expect((await api('GET', `/public/products/${ok.body.data.slug}`)).body.data.imageUrl).toBe(url);
      for (const bad of ['/api/public/uploads/../x.png', '/etc/passwd', 'javascript:alert(1)', '/api/public/uploads/khong-phai-uuid.png']) {
        const r = await api('POST', '/products', { token: t, body: { name: `IT ${rand(5)} Ảnh xấu`, price: 10_000, stockQuantity: 1, imageUrl: bad } });
        expect(r.status, bad).toBe(400);
      }
      const link = await api('POST', '/products', { token: t, body: { name: `IT ${rand(5)} Ảnh link`, price: 10_000, stockQuantity: 1, imageUrl: 'https://cdn.example.com/a.jpg' } });
      expect(link.status).toBe(201); // link http(s) vẫn dùng được
    });

    it('ảnh phụ: lưu theo thứ tự, bỏ trùng, khách xem được; không gửi thì giữ, gửi [] thì xóa', async () => {
      const t = admin();
      const url = (await upload(PNG, 'image/png', t)).body.data.url as string;
      const other = 'https://cdn.example.com/b.jpg';
      const p = await api('POST', '/products', { token: t, body: { name: `IT ${rand(5)} Nhiều ảnh`, price: 10_000, stockQuantity: 1, galleryUrls: [other, url, other] } });
      expect(p.status).toBe(201);
      expect(p.body.data.galleryUrls).toEqual([other, url]);
      expect((await api('GET', `/public/products/${p.body.data.slug}`)).body.data.galleryUrls).toEqual([other, url]);
      expect((await api('PATCH', `/products/${p.body.data.id}`, { token: t, body: { name: `IT ${rand(5)} Đổi tên` } })).body.data.galleryUrls).toEqual([other, url]);
      expect((await api('PATCH', `/products/${p.body.data.id}`, { token: t, body: { galleryUrls: [] } })).body.data.galleryUrls).toEqual([]);
      const tooMany = Array.from({ length: 9 }, (_, i) => `https://cdn.example.com/${i}.jpg`);
      expect((await api('PATCH', `/products/${p.body.data.id}`, { token: t, body: { galleryUrls: tooMany } })).status).toBe(400);
    });
  });

  describe('tra tên sản phẩm theo mã (product-summaries)', () => {
    it('trả cả sản phẩm ẩn, thuộc danh mục tắt và đã xóa kèm trạng thái; mã không có thì bỏ qua', async () => {
      const off = await dbCategory({ isActive: false });
      const [active, hidden, inOffCat, deleted] = await Promise.all([dbProduct(), dbProduct({ visible: false }), dbProduct({ categoryId: off.id }), dbProduct({ deleted: true })]);
      const ids = [active.id, hidden.id, inOffCat.id, deleted.id, uuidv7()].join(',');
      const r = await api('GET', `/product-summaries?ids=${ids}`, { token: token('AFFILIATE') });
      expect(r.status).toBe(200);
      const byId = Object.fromEntries((r.body.data as Array<{ id: string; availability: string; name: string }>).map((p) => [p.id, p]));
      expect(Object.keys(byId)).toHaveLength(4);
      expect(byId[active.id]).toMatchObject({ name: active.name, slug: active.slug, availability: 'ACTIVE' });
      expect(byId[hidden.id].availability).toBe('HIDDEN');
      expect(byId[inOffCat.id].availability).toBe('HIDDEN');
      expect(byId[deleted.id].availability).toBe('DELETED');
      expect(byId[active.id]).not.toHaveProperty('price');
      expect((await api('GET', `/product-summaries?ids=${active.id}`, { token: admin() })).status).toBe(200);
    });

    it('cần đăng nhập ADMIN hoặc CTV; ids sai thì 400', async () => {
      expect((await api('GET', `/product-summaries?ids=${uuidv7()}`)).status).toBe(401);
      expect((await api('GET', '/product-summaries?ids=khong-phai-uuid', { token: admin() })).status).toBe(400);
      expect((await api('GET', '/product-summaries', { token: admin() })).status).toBe(400);
    });
  });

  describe('admin: sản phẩm', () => {
    it('sản phẩm không bắt buộc có danh mục: tạo không kèm danh mục, hiện ở cửa hàng, giữ hàng được; gán rồi bỏ danh mục', async () => {
      const t = admin();
      const key = rand(5);
      const created = await api('POST', '/products', { token: t, body: { name: `IT ${key} Không danh mục`, price: 50_000, stockQuantity: 5 } });
      expect(created.status).toBe(201);
      expect(created.body.data.categoryId).toBeNull();
      expect(created.body.data.category).toBeUndefined();
      const id = created.body.data.id;
      const slug = created.body.data.slug;

      // cửa hàng thấy sản phẩm (danh sách, theo slug), không có thông tin danh mục
      const pub = await api('GET', `/public/products/${slug}`);
      expect(pub.status).toBe(200);
      expect(pub.body.data.category).toBeUndefined();
      expect((await api('GET', `/public/products?q=${encodeURIComponent(`IT ${key}`)}`)).body.data.map((x: any) => x.id)).toContain(id);

      // giữ hàng cho đơn (API nội bộ) hoạt động như sản phẩm có danh mục
      const orderId = uuidv7();
      expect((await reserve(orderId, [{ productId: id, quantity: 2 }])).status).toBe(200);
      expect((await api('GET', `/products/${id}`, { token: t })).body.data.stockQuantity).toBe(3);
      expect((await release(orderId)).status).toBe(200);

      // gán danh mục rồi bỏ danh mục (null); danh mục không tồn tại bị từ chối
      const cat = await dbCategory();
      const assigned = await api('PATCH', `/products/${id}`, { token: t, body: { categoryId: cat.id } });
      expect(assigned.body.data.category).toMatchObject({ id: cat.id });
      expect((await api('PATCH', `/products/${id}`, { token: t, body: { categoryId: uuidv7() } })).status).toBe(400);
      const cleared = await api('PATCH', `/products/${id}`, { token: t, body: { categoryId: null } });
      expect(cleared.status).toBe(200);
      expect(cleared.body.data.categoryId).toBeNull();
      expect((await api('GET', `/public/products/${slug}`)).status).toBe(200);
      expect((await api('GET', `/products?filter[categoryId]=${cat.id}&q=${encodeURIComponent(`IT ${key}`)}`, { token: t })).body.data).toEqual([]);
    });

    it('tạo sản phẩm: slug tự sinh, giảm giá, tồn đầu kỳ ghi vào sổ cái', async () => {
      const t = admin();
      const cat = await dbCategory();
      const key = rand(5);
      const r = await api('POST', '/products', {
        token: t,
        body: { categoryId: cat.id, name: `IT ${key} Khô cá lóc`, sku: `IT-${key}`, unit: 'gói 500g', price: 220_000, originalPrice: 250_000, stockQuantity: 80, imageUrl: 'https://cdn.example.com/kcl.jpg' },
      });
      expect(r.status).toBe(201);
      expect(r.body.data).toMatchObject({
        slug: `it-${key}-kho-ca-loc`, price: 220_000, originalPrice: 250_000, discountPercent: 12, stockQuantity: 80, isVisible: true, category: { id: cat.id },
      });
      const moves = await prisma.stockMovement.findMany({ where: { productId: r.body.data.id } });
      expect(moves).toHaveLength(1);
      expect(moves[0]).toMatchObject({ delta: 80, reason: StockMovementReasonCode.ADMIN_ADJUSTMENT, note: 'Tồn đầu kỳ' });
    });

    it('kiểm tra dữ liệu: giá gốc thấp hơn giá bán, danh mục không có, SKU và slug trùng, trường lạ', async () => {
      const t = admin();
      const cat = await dbCategory();
      const base = { categoryId: cat.id, name: `IT ${rand(5)} sp`, price: 100_000 };
      expect((await api('POST', '/products', { token: t, body: { ...base, originalPrice: 90_000 } })).status).toBe(400);
      expect((await api('POST', '/products', { token: t, body: { ...base, categoryId: uuidv7() } })).status).toBe(400);
      expect((await api('POST', '/products', { token: t, body: { ...base, price: -5 } })).status).toBe(400);
      expect((await api('POST', '/products', { token: t, body: { ...base, deletedAt: '2020-01-01' } })).status).toBe(400);

      const first = await api('POST', '/products', { token: t, body: { ...base, sku: `IT-${rand(5)}` } });
      expect(first.status).toBe(201);
      const dupSku = await api('POST', '/products', { token: t, body: { ...base, name: `IT ${rand(5)} khac`, sku: first.body.data.sku } });
      expect(dupSku.status).toBe(409);
      expect(dupSku.body.error.message).toContain('SKU');
      const dupSlug = await api('POST', '/products', { token: t, body: { ...base, name: `IT ${rand(5)} khac`, slug: first.body.data.slug } });
      expect(dupSlug.status).toBe(409);
    });

    it('sửa sản phẩm: đổi giá, kiểm tra giá gốc theo giá mới; không sửa được tồn kho', async () => {
      const t = admin();
      const p = await dbProduct({ price: 100_000, originalPrice: 120_000, stock: 5 });
      const ok = await api('PATCH', `/products/${p.id}`, { token: t, body: { price: 110_000, isVisible: false } });
      expect(ok.status).toBe(200);
      expect(ok.body.data).toMatchObject({ price: 110_000, isVisible: false, discountPercent: 8 });
      expect((await api('PATCH', `/products/${p.id}`, { token: t, body: { price: 130_000 } })).status).toBe(400); // giá gốc 120.000 < 130.000
      expect((await api('PATCH', `/products/${p.id}`, { token: t, body: { originalPrice: 100_000 } })).status).toBe(400);
      expect((await api('PATCH', `/products/${p.id}`, { token: t, body: { stockQuantity: 999 } })).status).toBe(400);
      expect((await api('PATCH', `/products/${p.id}`, { token: t, body: { categoryId: uuidv7() } })).status).toBe(400);
      expect(await stockOf(p.id)).toBe(5);
      expect((await api('PATCH', `/products/${uuidv7()}`, { token: t, body: { price: 1 } })).status).toBe(404);
    });

    it('danh sách admin thấy cả sản phẩm ẩn, lọc theo tồn kho; xóa mềm làm sản phẩm biến mất khỏi mọi nơi', async () => {
      const t = admin();
      const cat = await dbCategory();
      const hidden = await dbProduct({ categoryId: cat.id, visible: false, stock: 0 });
      const shown = await dbProduct({ categoryId: cat.id, stock: 9 });

      const all = await api('GET', `/products?filter[categoryId]=${cat.id}&sort=stockQuantity`, { token: t });
      expect(all.body.data.map((p: any) => p.id)).toEqual([hidden.id, shown.id]);
      expect(all.body.data[1].stockQuantity).toBe(9); // admin thấy tồn kho chính xác
      expect((await api('GET', `/products?filter[categoryId]=${cat.id}&filter[stockQuantity]=0`, { token: t })).body.data.map((p: any) => p.id)).toEqual([hidden.id]);

      const del = await api('DELETE', `/products/${shown.id}`, { token: t });
      expect(del.body.data).toEqual({ id: shown.id, deleted: true });
      expect((await api('GET', `/products/${shown.id}`, { token: t })).status).toBe(404);
      expect((await api('GET', `/public/products/${shown.slug}`)).status).toBe(404);
      expect((await api('DELETE', `/products/${shown.id}`, { token: t })).status).toBe(404);
      expect((await prisma.product.findUniqueOrThrow({ where: { id: shown.id } })).deletedAt).toBeInstanceOf(Date); // dữ liệu vẫn còn cho đơn cũ
    });
  });

  // ═════════════════════════ Admin: điều chỉnh tồn kho ═════════════════════════
  describe('admin: điều chỉnh tồn kho và sổ cái', () => {
    it('nhập thêm, giảm, không cho âm; mọi thay đổi có dòng trong sổ cái kèm người thực hiện', async () => {
      const adminUserId = uuidv7();
      const t = signAccessToken({ id: adminUserId, email: 'a@example.com', role: 'ADMIN' }, { ...config.jwt, privateKey: KEYS.privateKey });
      const p = await dbProduct({ stock: 10 });
      const other = await dbProduct({ stock: 10 });

      const up = await api('POST', `/products/${p.id}/stock-adjustments`, { token: t, body: { delta: 5, note: 'Nhập thêm lô mới' } });
      expect(up.status).toBe(201);
      expect(up.body.data).toMatchObject({ stockQuantity: 15, movement: { delta: 5, reason: 'ADMIN_ADJUSTMENT', note: 'Nhập thêm lô mới', createdBy: adminUserId } });
      expect((await api('POST', `/products/${p.id}/stock-adjustments`, { token: t, body: { delta: -3, note: 'Hàng hỏng' } })).body.data.stockQuantity).toBe(12);

      const tooMuch = await api('POST', `/products/${p.id}/stock-adjustments`, { token: t, body: { delta: -13, note: 'Giảm quá tay' } });
      expect(tooMuch.status).toBe(422);
      expect(await stockOf(p.id)).toBe(12);

      expect((await api('POST', `/products/${p.id}/stock-adjustments`, { token: t, body: { delta: 0, note: 'Không đổi' } })).status).toBe(400);
      expect((await api('POST', `/products/${p.id}/stock-adjustments`, { token: t, body: { delta: 5 } })).status).toBe(400); // thiếu lý do
      expect((await api('POST', `/products/${uuidv7()}/stock-adjustments`, { token: t, body: { delta: 1, note: 'abc' } })).status).toBe(404);
      expect((await api('POST', `/products/${(await dbProduct({ deleted: true })).id}/stock-adjustments`, { token: t, body: { delta: 1, note: 'abc' } })).status).toBe(404);

      const history = await api('GET', `/products/${p.id}/stock-movements?sort=createdAt`, { token: t });
      expect(history.body.data.map((m: any) => m.delta)).toEqual([5, -3]);
      expect(history.body.meta.pagination.total).toBe(2);
      expect((await api('GET', `/products/${other.id}/stock-movements`, { token: t })).body.data).toEqual([]); // không lẫn sản phẩm khác
      expect((await api('GET', `/products/${p.id}/stock-movements?filter[reason]=ORDER_PLACED`, { token: t })).body.data).toEqual([]);
      expect((await api('GET', `/products/${p.id}/stock-movements?filter[reason]=3`, { token: t })).status).toBe(400);
    });
  });

  // ═════════════════════════ Giữ hàng cho đơn ═════════════════════════
  describe('giữ hàng (internal/stock/reserve)', () => {
    it('trừ tồn, trả snapshot (tên, giá, tổng), ghi sổ cái; gộp dòng trùng sản phẩm', async () => {
      const p1 = await dbProduct({ price: 220_000, stock: 10 });
      const p2 = await dbProduct({ price: 85_000, stock: 5 });
      const orderId = uuidv7();
      const r = await reserve(orderId, [{ productId: p1.id, quantity: 2 }, { productId: p2.id, quantity: 1 }, { productId: p1.id, quantity: 1 }]);
      expect(r.status).toBe(200);
      expect(r.body.data.replayed).toBe(false);
      expect(r.body.data.subtotal).toBe(220_000 * 3 + 85_000);
      const item1 = r.body.data.items.find((i: any) => i.productId === p1.id);
      expect(item1).toMatchObject({ name: p1.name, sku: p1.sku, unit: 'hộp 500g', unitPrice: 220_000, quantity: 3, lineTotal: 660_000 });
      expect(await stockOf(p1.id)).toBe(7);
      expect(await stockOf(p2.id)).toBe(4);
      const moves = await movementsOf(orderId);
      expect(moves.map((m) => [m.productId, m.delta, m.reason]).sort()).toEqual(
        [[p1.id, -3, 1], [p2.id, -1, 1]].sort(),
      );
    });

    it('giảm theo số lượng: gộp các dòng cùng sản phẩm để xét bậc, áp % lên đơn giá', async () => {
      const p = await dbProduct({ price: 339_000, stock: 20 });
      await prisma.product.update({ where: { id: p.id }, data: { quantityDiscounts: [{ minQuantity: 3, percent: 10 }, { minQuantity: 5, percent: 15 }] } });
      const few = await dbProduct({ price: 50_000, stock: 20 });
      const r = await reserve(uuidv7(), [{ productId: p.id, quantity: 2 }, { productId: p.id, quantity: 1 }, { productId: few.id, quantity: 4 }]);
      expect(r.status).toBe(200);
      expect(r.body.data.items.find((i: any) => i.productId === p.id)).toMatchObject({ unitPrice: 305_100, quantity: 3, lineTotal: 915_300 });
      expect(r.body.data.items.find((i: any) => i.productId === few.id)).toMatchObject({ unitPrice: 50_000 }); // không đặt bậc thì giữ giá
      expect(r.body.data.subtotal).toBe(915_300 + 200_000);
    });

    it('gọi lại cùng đơn: trả bản phát lại, không trừ thêm; nội dung khác thì 409', async () => {
      const p = await dbProduct({ stock: 10 });
      const orderId = uuidv7();
      expect((await reserve(orderId, [{ productId: p.id, quantity: 2 }])).body.data.replayed).toBe(false);
      const again = await reserve(orderId, [{ productId: p.id, quantity: 2 }]);
      expect(again.status).toBe(200);
      expect(again.body.data.replayed).toBe(true);
      expect(await stockOf(p.id)).toBe(8);
      expect((await reserve(orderId, [{ productId: p.id, quantity: 3 }])).status).toBe(409);
      expect(await stockOf(p.id)).toBe(8);
    });

    it('thiếu tồn kho: 409 kèm số còn lại, và KHÔNG sản phẩm nào bị trừ (tất cả hoặc không gì cả)', async () => {
      const enough = await dbProduct({ stock: 10 });
      const short = await dbProduct({ stock: 2 });
      const orderId = uuidv7();
      const r = await reserve(orderId, [{ productId: enough.id, quantity: 5 }, { productId: short.id, quantity: 3 }]);
      expect(r.status).toBe(409);
      expect(r.body.error.details).toEqual([{ productId: short.id, requested: 3, available: 2 }]);
      expect(await stockOf(enough.id)).toBe(10);
      expect(await stockOf(short.id)).toBe(2);
      expect(await movementsOf(orderId)).toHaveLength(0);
    });

    it('sản phẩm không còn bán (ẩn, đã xóa, danh mục tắt, không tồn tại): 422 kèm danh sách', async () => {
      const hidden = await dbProduct({ visible: false });
      const deleted = await dbProduct({ deleted: true });
      const offCat = await dbProduct({ categoryId: (await dbCategory({ isActive: false })).id });
      const ghost = uuidv7();
      const ok = await dbProduct({ stock: 5 });
      const r = await reserve(uuidv7(), [{ productId: ok.id, quantity: 1 }, ...[hidden.id, deleted.id, offCat.id, ghost].map((productId) => ({ productId, quantity: 1 }))]);
      expect(r.status).toBe(422);
      expect(r.body.error.details.map((d: any) => d.productId).sort()).toEqual([hidden.id, deleted.id, offCat.id, ghost].sort());
      expect(await stockOf(ok.id)).toBe(5);
    });

    it('dữ liệu sai: không có dòng, số lượng 0, productId sai, thiếu orderId', async () => {
      const p = await dbProduct();
      expect((await reserve(uuidv7(), [])).status).toBe(400);
      expect((await reserve(uuidv7(), [{ productId: p.id, quantity: 0 }])).status).toBe(400);
      expect((await reserve(uuidv7(), [{ productId: 'abc', quantity: 1 }])).status).toBe(400);
      expect((await api('POST', '/internal/stock/reserve', { body: { items: [{ productId: p.id, quantity: 1 }] }, headers: internal })).status).toBe(400);
    });

    it('nhiều đơn đặt song song: không bao giờ bán quá tồn kho', async () => {
      const p = await dbProduct({ stock: 3 });
      const results = await Promise.all(Array.from({ length: 12 }, () => reserve(uuidv7(), [{ productId: p.id, quantity: 1 }])));
      expect(results.filter((r) => r.status === 200)).toHaveLength(3);
      expect(results.filter((r) => r.status === 409)).toHaveLength(9);
      expect(await stockOf(p.id)).toBe(0); // không âm
      expect(await prisma.stockMovement.count({ where: { productId: p.id, reason: StockMovementReasonCode.ORDER_PLACED } })).toBe(3);
    });

    it('nhiều đơn song song cùng lấy nhiều sản phẩm theo thứ tự khác nhau: không deadlock, không âm', async () => {
      const a = await dbProduct({ stock: 4 });
      const b = await dbProduct({ stock: 4 });
      const results = await Promise.all(Array.from({ length: 10 }, (_, i) =>
        reserve(uuidv7(), i % 2 ? [{ productId: a.id, quantity: 1 }, { productId: b.id, quantity: 1 }] : [{ productId: b.id, quantity: 1 }, { productId: a.id, quantity: 1 }])));
      const ok = results.filter((r) => r.status === 200).length;
      expect(ok).toBe(4);
      expect(results.every((r) => r.status === 200 || r.status === 409)).toBe(true); // không có 500
      expect([await stockOf(a.id), await stockOf(b.id)]).toEqual([0, 0]);
    });

    it('cùng một đơn gọi song song nhiều lần: chỉ trừ một lần', async () => {
      const p = await dbProduct({ stock: 10 });
      const orderId = uuidv7();
      const results = await Promise.all(Array.from({ length: 6 }, () => reserve(orderId, [{ productId: p.id, quantity: 2 }])));
      expect(results.every((r) => r.status === 200)).toBe(true);
      expect(results.filter((r) => r.body.data.replayed === false)).toHaveLength(1);
      expect(await stockOf(p.id)).toBe(8);
      expect(await movementsOf(orderId)).toHaveLength(1);
    });
  });

  // ═════════════════════════ Trả hàng ═════════════════════════
  // ═════════════════════════ Dọn hàng giữ cho đơn không tồn tại ═════════════════════════
  describe('dọn hàng giữ cho đơn không bao giờ được tạo', () => {
    const sweeper = () => app.get(OrphanReservationsService);
    const ageMovements = (orderIds: string[], minutes: number) =>
      prisma.$executeRawUnsafe(`UPDATE stock_movements SET created_at = UTC_TIMESTAMP(3) - INTERVAL ? MINUTE WHERE JSON_CONTAINS(?, JSON_QUOTE(order_id))`, minutes, JSON.stringify(orderIds));
    const reserved = async (qty = 3) => {
      const p = await dbProduct({ stock: 10 });
      const orderId = uuidv7();
      expect((await reserve(orderId, [{ productId: p.id, quantity: qty }])).status).toBe(200);
      return { p, orderId };
    };

    it('trả hàng cho đơn không có ở ordering; giữ nguyên đơn có thật và đơn còn quá mới', async () => {
      const orphan = await reserved();
      const legit = await reserved();
      const young = await reserved(); // vừa giữ hàng: ordering có thể đang tạo đơn, chưa được đụng tới
      ordering.orders.add(legit.orderId);
      await ageMovements([orphan.orderId, legit.orderId], 20);

      const r = await sweeper().runOnce();
      expect(r.skipped).toBe(false);
      expect(r.released).toContain(orphan.orderId);
      expect(r.released).not.toContain(legit.orderId);
      expect(r.released).not.toContain(young.orderId);

      expect(await stockOf(orphan.p.id)).toBe(10); // đã trả đủ
      expect(await stockOf(legit.p.id)).toBe(7); // vẫn đang giữ cho đơn thật
      expect(await stockOf(young.p.id)).toBe(7);
      const moves = await movementsOf(orphan.orderId);
      expect(moves.map((m) => m.reason)).toEqual([StockMovementReasonCode.ORDER_PLACED, StockMovementReasonCode.ORDER_CANCELLED]);
    });

    it('lượt sau không trả lại lần hai và không xét lại đơn đã trả', async () => {
      const orphan = await reserved();
      await ageMovements([orphan.orderId], 20);
      expect((await sweeper().runOnce()).released).toContain(orphan.orderId);
      expect((await sweeper().runOnce()).released).not.toContain(orphan.orderId);
      expect(await stockOf(orphan.p.id)).toBe(10);
      expect((await movementsOf(orphan.orderId)).filter((m) => m.reason === StockMovementReasonCode.ORDER_CANCELLED)).toHaveLength(1);
    });

    it('ordering không trả lời: bỏ lượt, KHÔNG trả hàng (không đoán); ordering sống lại thì trả', async () => {
      const orphan = await reserved();
      await ageMovements([orphan.orderId], 20);

      ordering.mode = 'down';
      const down = await sweeper().runOnce();
      expect(down.skipped).toBe(true);
      expect(down.released).toEqual([]);
      expect(await stockOf(orphan.p.id)).toBe(7);

      ordering.mode = 'ok';
      expect((await sweeper().runOnce()).released).toContain(orphan.orderId);
      expect(await stockOf(orphan.p.id)).toBe(10);
    });

    it('chỉ xét trong khoảng thời gian gần đây: lần giữ hàng cũ hơn 24 giờ không bị đụng', async () => {
      const old = await reserved();
      await ageMovements([old.orderId], 25 * 60);
      expect((await sweeper().runOnce()).released).not.toContain(old.orderId);
      expect(await stockOf(old.p.id)).toBe(7);
    });

    it('đơn đã được trả hàng bằng đường thường (hủy đơn) thì không xét nữa', async () => {
      const x = await reserved();
      await ageMovements([x.orderId], 20);
      expect((await release(x.orderId)).status).toBe(200);
      const before = ordering.calls;
      const r = await sweeper().runOnce();
      expect(r.released).not.toContain(x.orderId);
      expect(await stockOf(x.p.id)).toBe(10);
      expect(ordering.calls).toBeGreaterThanOrEqual(before); // có thể hỏi ordering về đơn khác, nhưng không về đơn này
    });
  });

  describe('tắt quản lý tồn kho (catalog-settings)', () => {
    afterAll(() => setStockTracking(true));

    it('admin xem và sửa công tắc; khách đọc được trạng thái; giá trị sai thì 400, khóa lạ 404', async () => {
      const list = await api('GET', '/catalog-settings', { token: admin() });
      expect(list.status).toBe(200);
      expect(list.body.data).toEqual([expect.objectContaining({ key: STOCK_TRACKING_KEY, kind: 'bool', value: true })]);
      expect((await api('GET', '/catalog-settings')).status).toBe(401);
      expect((await api('PATCH', `/catalog-settings/${STOCK_TRACKING_KEY}`, { token: admin(), body: { value: 'off' } })).status).toBe(400);
      expect((await api('PATCH', '/catalog-settings/khong-co', { token: admin(), body: { value: false } })).status).toBe(404);
      const off = await api('PATCH', `/catalog-settings/${STOCK_TRACKING_KEY}`, { token: admin(), body: { value: false } });
      expect(off.status).toBe(200);
      expect(off.body.data.value).toBe(false);
      expect((await api('GET', '/public/catalog-settings')).body.data).toMatchObject({ stockTrackingEnabled: false });
    });

    it('khi tắt: đặt vượt tồn vẫn được, không trừ kho, không ghi sổ; trả hàng không cộng gì', async () => {
      await setStockTracking(false);
      const p = await dbProduct({ stock: 0 });
      const orderId = uuidv7();
      const r = await reserve(orderId, [{ productId: p.id, quantity: 5 }]);
      expect(r.status).toBe(200);
      expect(r.body.data).toMatchObject({ orderId, items: [{ productId: p.id, quantity: 5 }] });
      expect(await stockOf(p.id)).toBe(0);
      expect(await movementsOf(orderId)).toEqual([]);
      expect((await release(orderId)).body.data).toEqual({ released: false, reason: 'NO_RESERVATION' });
      expect(await stockOf(p.id)).toBe(0);
    });

    it('khi tắt: sản phẩm đang ẩn vẫn bị từ chối (NOT_AVAILABLE)', async () => {
      await setStockTracking(false);
      const hidden = await dbProduct({ stock: 5, visible: false });
      const r = await reserve(uuidv7(), [{ productId: hidden.id, quantity: 1 }]);
      expect(r.status).toBe(422);
      expect(r.body.error.details).toEqual([{ productId: hidden.id, reason: 'NOT_AVAILABLE' }]);
    });

    it('đơn giữ hàng lúc còn bật: gọi lại khi đã tắt vẫn phát lại, hủy vẫn cộng lại kho', async () => {
      await setStockTracking(true);
      const p = await dbProduct({ stock: 10 });
      const orderId = uuidv7();
      await reserve(orderId, [{ productId: p.id, quantity: 3 }]);
      await setStockTracking(false);
      const again = await reserve(orderId, [{ productId: p.id, quantity: 3 }]);
      expect(again.body.data.replayed).toBe(true);
      expect(await stockOf(p.id)).toBe(7);
      expect((await release(orderId)).body.data).toEqual({ released: true, alreadyReleased: false });
      expect(await stockOf(p.id)).toBe(10);
    });
  });

  describe('trả hàng (internal/stock/release và sự kiện đơn hủy)', () => {
    it('trả hàng về kho, idempotent; đơn chưa giữ hàng thì không làm gì', async () => {
      const p = await dbProduct({ stock: 10 });
      const orderId = uuidv7();
      await reserve(orderId, [{ productId: p.id, quantity: 4 }]);
      expect(await stockOf(p.id)).toBe(6);

      expect((await release(orderId)).body.data).toEqual({ released: true, alreadyReleased: false });
      expect(await stockOf(p.id)).toBe(10);
      expect((await release(orderId)).body.data).toEqual({ released: true, alreadyReleased: true });
      expect(await stockOf(p.id)).toBe(10); // không cộng lần hai
      expect((await movementsOf(orderId)).map((m) => m.delta)).toEqual([-4, 4]);

      expect((await release(uuidv7())).body.data).toEqual({ released: false, reason: 'NO_RESERVATION' });
    });

    it('nhiều yêu cầu trả hàng song song: chỉ cộng một lần', async () => {
      const p = await dbProduct({ stock: 10 });
      const orderId = uuidv7();
      await reserve(orderId, [{ productId: p.id, quantity: 5 }]);
      const results = await Promise.all(Array.from({ length: 6 }, () => release(orderId)));
      expect(results.every((r) => r.status === 200 && r.body.data.released === true)).toBe(true);
      expect(await stockOf(p.id)).toBe(10);
      expect(await prisma.stockMovement.count({ where: { orderId, reason: StockMovementReasonCode.ORDER_CANCELLED } })).toBe(1);
    });

    it('sự kiện đơn bị HỦY từ RabbitMQ trả hàng; gửi lặp không cộng hai lần; hoàn tất hoặc bị trả thì không tự nhập kho', async () => {
      const p = await dbProduct({ stock: 10 });
      const cancelled = uuidv7();
      const completed = uuidv7();
      const returned = uuidv7();
      for (const id of [cancelled, completed, returned]) await reserve(id, [{ productId: p.id, quantity: 2 }]);
      expect(await stockOf(p.id)).toBe(4);

      const evCompleted = statusEvent(completed, 'COMPLETED');
      const evReturned = statusEvent(returned, 'RETURNED');
      const evCancelled = statusEvent(cancelled, 'CANCELLED');
      // Consumer xử lý tuần tự theo thứ tự gửi, nên khi tin HỦY (gửi cuối) xong thì hai tin trước đã xử lý xong.
      for (const e of [evCompleted, evReturned, evCancelled]) { publishedEventIds.push(e.id); await publisher.publish(e); }
      await waitProcessed(evCancelled.id);

      await waitFor(async () => (await stockOf(p.id)) === 6, 'tồn kho được trả về sau khi đơn hủy');
      await publisher.publish(evCancelled); // gửi lặp
      await new Promise((r) => setTimeout(r, 500));
      expect(await stockOf(p.id)).toBe(6); // chỉ trả đơn bị hủy (2), đơn hoàn tất và đơn bị trả giữ nguyên
      expect(await prisma.stockMovement.count({ where: { orderId: cancelled, reason: StockMovementReasonCode.ORDER_CANCELLED } })).toBe(1);
      expect(await prisma.stockMovement.count({ where: { orderId: { in: [completed, returned] }, reason: StockMovementReasonCode.ORDER_CANCELLED } })).toBe(0);
    });
  });
});
