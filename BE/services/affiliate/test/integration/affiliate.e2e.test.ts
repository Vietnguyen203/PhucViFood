// Test tích hợp service affiliate: Postgres (affiliate_db) + RabbitMQ thật, gọi API qua HTTP thật.
// Chạy: pnpm --filter @phucvi/affiliate test:integration
import * as amqp from 'amqplib';
import { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { setupApp } from '@phucvi/shared-library/api';
import { generateJwtKeyPair, signAccessToken } from '@phucvi/shared-library/auth';
import {
  AdjustmentStatusCodec, AffiliateStatusCodec, CommissionStatusCodec, PayoutRequestStatusCodec, EventTypes, createEnvelope, type AffiliateStatus, type EventEnvelope,
} from '@phucvi/shared-library/contracts';
import { RabbitMqClient } from '@phucvi/shared-library/messaging';
import { toVnDateString, uuidv7 } from '@phucvi/shared-library/utils';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module';
import { loadConfig, type AppConfig } from '../../src/config/app-config';
import { PrismaService } from '../../src/prisma/prisma.service';

/** Cặp khóa riêng của file test: service chỉ nhận khóa công khai, test giữ khóa riêng để ký token thay cho user service. */
const KEYS = generateJwtKeyPair();

const enabled = process.env.RUN_INTEGRATION === '1';
const DB_URL = process.env.AFFILIATE_DATABASE_URL ?? 'mysql://root:mariadb@127.0.0.1:3307/affiliate_db';
const RABBIT_URL = process.env.RABBITMQ_URL ?? 'amqp://phucvi:phucvi@127.0.0.1:5672';
const INTERNAL_KEY = 'integration-internal-key-1234567890';

const rand = (n: number) => Math.random().toString(36).slice(2, 2 + n).padEnd(n, '0');
const digits = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join('');
const day = (offsetDays: number) => new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);

describe.skipIf(!enabled)('service affiliate (HTTP + Postgres + RabbitMQ thật)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let config: AppConfig;
  let base: string;
  let publisher: RabbitMqClient;
  let rawConn: Awaited<ReturnType<typeof amqp.connect>>;

  // Theo dõi dữ liệu test để dọn.
  const affiliateIds: string[] = [];
  const publishedEventIds: string[] = [];
  const orderCodes: string[] = [];

  // ───────── Hỗ trợ ─────────
  const tokenFor = (userId: string, role: 'ADMIN' | 'AFFILIATE' | 'TEAM', email = `${rand(6)}@example.com`) =>
    signAccessToken({ id: userId, email, role }, { ...config.jwt, privateKey: KEYS.privateKey });
  const adminToken = () => tokenFor(uuidv7(), 'ADMIN');
  const PRIVATE_DIR = mkdtempSync(join(tmpdir(), 'phucvi-it-private-'));
  /** Ảnh PNG 1x1 hợp lệ (đủ để kiểm tra theo byte đầu). */
  const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000100e221bc330000000049454e44ae426082', 'hex');
  const putIdCard = async (token: string, side: string, body: Buffer = PNG, type = 'image/png') => {
    const res = await fetch(`${base}/me/affiliate/id-card/${side}`, { method: 'PUT', headers: { authorization: `Bearer ${token}`, 'content-type': type }, body: new Uint8Array(body) });
    return { status: res.status, body: (await res.json()) as any };
  };
  /** CTV tải đủ hai mặt CCCD (bắt buộc trước khi lập hồ sơ). */
  const uploadCards = async (token: string) => { for (const side of ['front', 'back']) expect((await putIdCard(token, side)).status).toBe(200); };
  const idNo = () => digits(12);

  async function api(method: string, path: string, opts: { token?: string; body?: unknown; headers?: Record<string, string> } = {}) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}), ...opts.headers },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
    return { status: res.status, body: (await res.json()) as any };
  }

  async function waitFor<T>(fn: () => Promise<T | undefined | null | false>, what: string, ms = 10_000): Promise<T> {
    const start = Date.now();
    for (;;) {
      const v = await fn();
      if (v) return v;
      if (Date.now() - start > ms) throw new Error(`Hết thời gian chờ: ${what}`);
      await new Promise((r) => setTimeout(r, 60));
    }
  }

  /** Tạo CTV trực tiếp trong DB (không phụ thuộc dữ liệu seed hay ngày hiện tại). */
  async function makeAffiliate(over: { status?: AffiliateStatus; start?: string; end?: string | null; rate?: number } = {}) {
    const userId = uuidv7();
    const code = `it${rand(6)}`;
    const phone = `+849${digits(8)}`;
    const a = await prisma.affiliate.create({
      data: {
        userId, fullName: `IT-${code}`, phone, referralCode: code, status: AffiliateStatusCodec.toCode(over.status ?? 'ACTIVE'),
        contractStart: new Date(`${over.start ?? day(-1)}T00:00:00Z`),
        contractEnd: over.end === null ? null : new Date(`${over.end ?? day(365)}T00:00:00Z`),
        commissionRateBps: over.rate ?? 1000,
      },
    });
    affiliateIds.push(a.id);
    return { ...a, token: tokenFor(userId, 'AFFILIATE', `${code}@example.com`) };
  }

  const placedEvent = (o: { orderId?: string; code?: string; affiliateId: string | null; rate: number | null; subtotal: number; self?: boolean; discount?: number }) => {
    const orderId = o.orderId ?? uuidv7();
    const code = o.code ?? `IT-${rand(8).toUpperCase()}`;
    orderCodes.push(code);
    return createEnvelope({
      type: EventTypes.ORDER_PLACED, source: 'ordering', aggregateType: 'Order', aggregateId: orderId,
      payload: {
        orderId, code, customerId: uuidv7(), placedAt: new Date().toISOString(),
        subtotalAmount: o.subtotal, shippingFee: 30_000, ...(o.discount === undefined ? {} : { discountAmount: o.discount }), totalAmount: o.subtotal - (o.discount ?? 0) + 30_000,
        affiliateId: o.affiliateId, linkId: null, channelCode: 'facebook', referralCodeUsed: 'x',
        attributionSource: o.affiliateId ? 'LINK' : null, isSelfPurchase: o.self ?? false, commissionRateBps: o.rate, items: [],
      },
    });
  };
  const statusEvent = (placed: EventEnvelope<'ordering.order.placed'>, to: 'COMPLETED' | 'CANCELLED' | 'RETURNED' | 'DELIVERED', receivedBy: 'CUSTOMER' | 'ADMIN' | null = null) =>
    createEnvelope({
      type: EventTypes.ORDER_STATUS_CHANGED, source: 'ordering', aggregateType: 'Order', aggregateId: placed.payload.orderId,
      payload: {
        orderId: placed.payload.orderId, code: placed.payload.code, fromStatus: null, toStatus: to, actorType: 'ADMIN',
        actorId: null, at: new Date().toISOString(), receivedBy,
      },
    });
  async function publish(...events: EventEnvelope[]) {
    for (const e of events) { publishedEventIds.push(e.id); await publisher.publish(e); }
  }
  const commissionOf = (orderId: string) => prisma.commission.findUnique({ where: { orderId } });
  const waitCommission = (orderId: string, status?: 'ESTIMATED' | 'CONFIRMED' | 'PAID' | 'CANCELLED') =>
    waitFor(async () => {
      const c = await commissionOf(orderId);
      return c && (!status || c.status === CommissionStatusCodec.toCode(status)) ? c : null;
    }, `hoa hồng ${orderId} ${status ?? ''}`);
  /** Chờ tới khi sự kiện đã được consumer xử lý xong (có dòng inbox). */
  const waitProcessed = (eventId: string) =>
    waitFor(async () => {
      const r = await prisma.$queryRawUnsafe<Array<{ n: bigint }>>(`SELECT count(*) AS n FROM inbox_events WHERE message_id = ?`, eventId);
      return Number(r[0].n) > 0;
    }, `sự kiện ${eventId} được xử lý`);
  const outboxCount = async (schema: 'affiliate' | 'commission', aggregateId: string) =>
    Number((await prisma.$queryRawUnsafe<Array<{ n: bigint }>>(`SELECT count(*) AS n FROM ${schema === 'commission' ? 'commission_outbox_events' : 'outbox_events'} WHERE aggregate_id = ?`, aggregateId))[0].n);

  /** Ordering giả cho API doanh thu kỳ của team: trả doanh thu theo affiliateId, hoặc lỗi 500 khi `orderingDown`. */
  const fakeRevenue = new Map<string, { orders: number; revenue: number }>();
  let orderingDown = false;
  let orderingCalls = 0;
  let orderingServer: Server;
  const startFakeOrdering = async () => {
    orderingServer = createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => { raw += c; });
      req.on('end', () => {
        orderingCalls++;
        const send = (status: number, body: object) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
        if (req.headers['x-internal-key'] !== INTERNAL_KEY) return send(401, { success: false, error: { code: 'UNAUTHORIZED' } });
        if (orderingDown) return send(500, { success: false, error: { code: 'INTERNAL_ERROR' } });
        if (req.method !== 'POST' || !req.url?.endsWith('/internal/affiliates/team-revenue')) return send(404, { success: false, error: { code: 'NOT_FOUND' } });
        const { periods } = JSON.parse(raw) as { periods: Array<{ key: string; affiliateId: string }> };
        send(200, { success: true, data: { results: periods.map((p) => ({ key: p.key, ...(fakeRevenue.get(p.affiliateId) ?? { orders: 0, revenue: 0 }) })) } });
      });
    });
    await new Promise<void>((r) => orderingServer.listen(0, '127.0.0.1', r));
    return `http://127.0.0.1:${(orderingServer.address() as AddressInfo).port}/api`;
  };

  beforeAll(async () => {
    process.env.AFFILIATE_DATABASE_URL = DB_URL;
    const orderingUrl = await startFakeOrdering();
    config = loadConfig({
      AFFILIATE_DATABASE_URL: DB_URL, RABBITMQ_URL: RABBIT_URL,
      JWT_PUBLIC_KEY: KEYS.publicKey, JWT_ISSUER: 'phucvi-it',
      INTERNAL_API_KEY: INTERNAL_KEY, AFFILIATE_EVENT_QUEUE: `affiliate.it.${rand(8)}`, OUTBOX_RELAY_ENABLED: 'false',
      PRIVATE_DIR,
      ORDERING_URL: orderingUrl, DOWNSTREAM_TIMEOUT_MS: '1500',
      DOWNSTREAM_BREAKER_THRESHOLD: '1000', DOWNSTREAM_RETRY_ATTEMPTS: '1', DOWNSTREAM_RETRY_BASE_MS: '10',
    });
    app = await NestFactory.create(AppModule.forRoot(config), { logger: false });
    setupApp(app, { globalPrefix: 'api' });
    await app.listen(0);
    base = `${(await app.getUrl()).replace('[::1]', 'localhost')}/api`;
    prisma = app.get(PrismaService);
    publisher = new RabbitMqClient({ url: RABBIT_URL, serviceName: 'ordering' });
    await publisher.connect(5);
    rawConn = await amqp.connect(RABBIT_URL);
  });

  afterAll(async () => {
    const ids = affiliateIds;
    await prisma.$executeRawUnsafe(`DELETE FROM adjustments WHERE order_code LIKE 'IT-%' OR JSON_CONTAINS(?, JSON_QUOTE(affiliate_id))`, JSON.stringify(ids));
    await prisma.$executeRawUnsafe(`DELETE FROM commissions WHERE order_code LIKE 'IT-%' OR JSON_CONTAINS(?, JSON_QUOTE(affiliate_id))`, JSON.stringify(ids));
    rmSync(PRIVATE_DIR, { recursive: true, force: true });
    await prisma.$executeRawUnsafe(`DELETE FROM payout_requests WHERE JSON_CONTAINS(?, JSON_QUOTE(affiliate_id))`, JSON.stringify(ids));
    await prisma.$executeRawUnsafe(`DELETE FROM payouts WHERE JSON_CONTAINS(?, JSON_QUOTE(affiliate_id))`, JSON.stringify(ids));
    await prisma.$executeRawUnsafe(`DELETE FROM commission_outbox_events WHERE JSON_CONTAINS(?, JSON_QUOTE(JSON_UNQUOTE(JSON_EXTRACT(payload, '$.payload.affiliateId'))))`, JSON.stringify(ids));
    await prisma.$executeRawUnsafe(`DELETE FROM outbox_events WHERE JSON_CONTAINS(?, JSON_QUOTE(aggregate_id))`, JSON.stringify(ids));
    await prisma.$executeRawUnsafe(`DELETE FROM inbox_events WHERE JSON_CONTAINS(?, JSON_QUOTE(message_id))`, JSON.stringify(publishedEventIds));
    await prisma.$executeRawUnsafe(`DELETE FROM affiliate_links WHERE JSON_CONTAINS(?, JSON_QUOTE(affiliate_id))`, JSON.stringify(ids));
    await prisma.$executeRawUnsafe(`DELETE FROM team_periods WHERE JSON_CONTAINS(?, JSON_QUOTE(affiliate_id))`, JSON.stringify(ids));
    // Khóa ngoại người giới thiệu không tự đặt NULL khi xóa (MariaDB: cột có CHECK nên khóa ngoại để RESTRICT): gỡ trước rồi mới xóa.
    await prisma.$executeRawUnsafe(`UPDATE affiliates SET referred_by_id = NULL WHERE JSON_CONTAINS(?, JSON_QUOTE(id))`, JSON.stringify(ids));
    await prisma.$executeRawUnsafe(`DELETE FROM affiliates WHERE JSON_CONTAINS(?, JSON_QUOTE(id))`, JSON.stringify(ids));
    const ch = await rawConn.createChannel();
    await ch.deleteQueue(config.eventQueue).catch(() => undefined);
    await ch.deleteQueue(`${config.eventQueue}.dlq`).catch(() => undefined);
    await rawConn.close();
    await publisher.close();
    await app.close();
    await new Promise((r) => orderingServer.close(r));
    void orderCodes;
  });

  // ═════════════════════════ Phân quyền ═════════════════════════
  describe('phân quyền', () => {
    it('API cần đăng nhập, đúng vai trò; API công khai không cần', async () => {
      expect((await api('GET', '/me/affiliate')).status).toBe(401);
      expect((await api('GET', '/me/affiliate', { token: adminToken() })).status).toBe(403); // ADMIN không có hồ sơ CTV
      expect((await api('GET', '/affiliates', { token: (await makeAffiliate()).token })).status).toBe(403);
      expect((await api('GET', '/commissions')).status).toBe(401);
      expect((await api('POST', '/payouts', { token: (await makeAffiliate()).token, body: {} })).status).toBe(403);
      expect((await api('GET', '/health')).status).toBe(200);
      expect((await api('GET', '/public/referrals/khongco1')).status).toBe(200);
    });
  });

  // ═════════════════════════ Hồ sơ CTV và duyệt ═════════════════════════
  describe('hồ sơ CTV và duyệt', () => {
    const userId = uuidv7();
    let token = '';
    beforeAll(() => { token = tokenFor(userId, 'AFFILIATE'); }); // sau khi cấu hình đã được khởi tạo
    let code = ''; // mã do hệ thống tự sinh, gán sau khi tạo hồ sơ
    const phone = `09${digits(8)}`;
    let affiliateId = '';

    it('chưa có hồ sơ thì 404', async () => {
      expect((await api('GET', '/me/affiliate', { token })).status).toBe(404);
    });

    it('CTV tạo hồ sơ: PENDING, SĐT chuẩn hóa +84, mã tự sinh, ghi người giới thiệu (mã chữ hoa vẫn khớp)', async () => {
      await uploadCards(token);
      const referrer = await makeAffiliate();
      const r = await api('POST', '/me/affiliate', { token, body: { fullName: '  Nguyễn Thị Test ', phone, referrerCode: referrer.referralCode.toUpperCase(), bankName: 'Vietcombank', bankAccountNo: '0011000000009', idNumber: idNo(), socialUrl: 'https://facebook.com/test' } });
      expect(r.status).toBe(201);
      expect(r.body.data).toMatchObject({ status: 'PENDING', fullName: 'Nguyễn Thị Test', userId, referrer: { fullName: referrer.fullName, referralCode: referrer.referralCode } });
      code = r.body.data.referralCode;
      expect(code).toMatch(/^[a-z0-9]{4,12}$/);
      expect(r.body.data.phone).toBe(`+84${phone.slice(1)}`);
      affiliateId = r.body.data.id;
      affiliateIds.push(affiliateId);
      expect((await api('GET', '/me/affiliate', { token })).body.data.id).toBe(affiliateId);
    });

    it('ghi sự kiện PENDING vào outbox cùng transaction', async () => {
      expect(await outboxCount('affiliate', affiliateId)).toBe(1);
    });

    it('từ chối: hồ sơ thứ hai, SĐT đã dùng, mã người giới thiệu sai, tự đặt mã hay status, dữ liệu sai', async () => {
      const dup = await api('POST', '/me/affiliate', { token, body: { fullName: 'Test Hai', phone: `09${digits(8)}`, idNumber: idNo() } });
      expect(dup.status).toBe(409);

      const other = tokenFor(uuidv7(), 'AFFILIATE');
      await uploadCards(other);
      const samePhone = await api('POST', '/me/affiliate', { token: other, body: { fullName: 'Test Ba', phone, idNumber: idNo() } });
      expect(samePhone.status).toBe(409);
      expect(samePhone.body.error.message).toContain('Số điện thoại');
      // Mã người giới thiệu không có, hoặc thuộc CTV chưa được duyệt (chính hồ sơ PENDING vừa tạo).
      for (const referrerCode of ['khongco123', code]) {
        const bad = await api('POST', '/me/affiliate', { token: other, body: { fullName: 'Test Ba', phone: `09${digits(8)}`, referrerCode, idNumber: idNo() } });
        expect(bad.status).toBe(400);
      }

      for (const body of [
        { fullName: 'Test', phone: '123', idNumber: idNo() },
        { fullName: 'Test', phone: `09${digits(8)}`, referrerCode: 'abc', idNumber: idNo() },
        { fullName: 'Test', phone: `09${digits(8)}`, referrerCode: 'admin', idNumber: idNo() },
        { fullName: 'Test', phone: `09${digits(8)}`, referralCode: `it${rand(6)}`, idNumber: idNo() }, // không tự đặt mã của mình
        { fullName: 'Test', phone: `09${digits(8)}`, idNumber: idNo(), status: 'ACTIVE' }, // không tự kích hoạt được
        { fullName: 'Test', phone: `09${digits(8)}` }, // thiếu số CCCD
        { fullName: 'Test', phone: `09${digits(8)}`, idNumber: '12345' }, // CCCD không đủ 12 số
        { fullName: 'Test', phone: `09${digits(8)}`, idNumber: idNo(), socialUrl: 'facebook.com/abc' }, // link không có http(s)
      ]) expect((await api('POST', '/me/affiliate', { token: other, body })).status).toBe(400);
    });

    it('CTV sửa họ tên và thông tin nhận tiền, không sửa được SĐT hay mã', async () => {
      const ok = await api('PATCH', '/me/affiliate', { token, body: { bankName: 'Techcombank' } });
      expect(ok.status).toBe(200);
      expect(ok.body.data.bankName).toBe('Techcombank');
      expect((await api('PATCH', '/me/affiliate', { token, body: { phone: '0912345678' } })).status).toBe(400);
      expect((await api('PATCH', '/me/affiliate', { token, body: { referralCode: 'doima1' } })).status).toBe(400);
    });

    it('admin xem danh sách, tìm kiếm, lọc theo trạng thái', async () => {
      const admin = adminToken();
      const found = await api('GET', `/affiliates?q=${code}&filter[status]=PENDING`, { token: admin });
      expect(found.status).toBe(200);
      expect(found.body.data.map((a: any) => a.id)).toEqual([affiliateId]);
      expect((await api('GET', `/affiliates/${affiliateId}`, { token: admin })).body.data.referralCode).toBe(code);
      expect((await api('GET', '/affiliates?filter[status]=2', { token: admin })).status).toBe(400); // lọc bằng tên, không bằng mã số
    });

    it('duyệt: cần ngày bắt đầu hợp đồng hợp lệ; khoảng ngày phải đúng', async () => {
      const admin = adminToken();
      expect((await api('POST', `/affiliates/${affiliateId}/approve`, { token: admin, body: {} })).status).toBe(400);
      expect((await api('POST', `/affiliates/${affiliateId}/approve`, { token: admin, body: { contractStart: '2026-02-30' } })).status).toBe(400);
      expect((await api('POST', `/affiliates/${affiliateId}/approve`, { token: admin, body: { contractStart: '2026-06-01', contractEnd: '2026-05-01' } })).status).toBe(400);
      const ok = await api('POST', `/affiliates/${affiliateId}/approve`, { token: admin, body: { contractStart: day(-1), contractEnd: day(365), commissionRateBps: 1200, note: 'Duyệt' } });
      expect(ok.status).toBe(200);
      expect(ok.body.data).toMatchObject({ status: 'ACTIVE', commissionRateBps: 1200, contractStart: day(-1), contractEnd: day(365), note: 'Duyệt' });
      expect(ok.body.data.approvedAt).toBeTruthy();
    });

    it('chỉ chuyển trạng thái theo luồng hợp lệ', async () => {
      const admin = adminToken();
      const act = (what: string, body: object = {}) => api('POST', `/affiliates/${affiliateId}/${what}`, { token: admin, body });
      expect((await act('approve', { contractStart: day(-1) })).status).toBe(422); // đã ACTIVE
      expect((await act('reject')).status).toBe(422); // ACTIVE không từ chối được
      expect((await act('reactivate')).status).toBe(422); // chưa bị khóa
      expect((await act('suspend', { note: 'Vi phạm' })).body.data.status).toBe('SUSPENDED');
      expect((await act('suspend')).status).toBe(422);
      expect((await act('reactivate')).body.data.status).toBe('ACTIVE');
      expect((await api('POST', `/affiliates/${uuidv7()}/suspend`, { token: admin, body: {} })).status).toBe(404);
    });

    it('mỗi lần đổi trạng thái đều phát sự kiện: PENDING, ACTIVE, SUSPENDED, ACTIVE', async () => {
      const rows = await prisma.$queryRawUnsafe<Array<{ event_type: string; to_status: string }>>(
        `SELECT event_type, JSON_UNQUOTE(JSON_EXTRACT(payload, '$.payload.toStatus')) AS to_status FROM outbox_events WHERE aggregate_id = ? ORDER BY created_at, id`, affiliateId,
      );
      expect(rows.map((r) => r.to_status)).toEqual(['PENDING', 'ACTIVE', 'SUSPENDED', 'ACTIVE']);
      expect(new Set(rows.map((r) => r.event_type))).toEqual(new Set(['affiliate.affiliate.status_changed']));
    });

    it('từ chối hồ sơ PENDING; admin chỉnh tỷ lệ và hợp đồng', async () => {
      const admin = adminToken();
      const t = tokenFor(uuidv7(), 'AFFILIATE');
      await uploadCards(t);
      const created = await api('POST', '/me/affiliate', { token: t, body: { fullName: 'Test Bốn', phone: `09${digits(8)}`, idNumber: idNo() } });
      affiliateIds.push(created.body.data.id);
      const rejected = await api('POST', `/affiliates/${created.body.data.id}/reject`, { token: admin, body: { note: 'Thiếu thông tin' } });
      expect(rejected.body.data.status).toBe('REJECTED');
      expect((await api('POST', `/affiliates/${created.body.data.id}/approve`, { token: admin, body: { contractStart: day(0) } })).status).toBe(422); // REJECTED là cuối

      const edit = await api('PATCH', `/affiliates/${affiliateId}`, { token: admin, body: { commissionRateBps: 1500, contractEnd: day(400) } });
      expect(edit.status).toBe(200);
      expect(edit.body.data).toMatchObject({ commissionRateBps: 1500, contractEnd: day(400) });
      expect((await api('PATCH', `/affiliates/${affiliateId}`, { token: admin, body: { commissionRateBps: 20_000 } })).status).toBe(400);
      expect((await api('PATCH', `/affiliates/${affiliateId}`, { token: admin, body: { contractEnd: '2000-01-01' } })).status).toBe(400); // trước ngày bắt đầu
      expect((await api('PATCH', `/affiliates/${affiliateId}`, { token: admin, body: { status: 'ACTIVE' } })).status).toBe(400); // không đổi trạng thái qua PATCH
    });
  });

  // ═════════════════════════ Link theo kênh ═════════════════════════
  describe('link theo kênh', () => {
    it('CTV tạo, liệt kê, tắt link; chỉ thấy và sửa link của mình', async () => {
      const a = await makeAffiliate();
      const b = await makeAffiliate();
      const created = await api('POST', '/me/links', { token: a.token, body: { channelCode: ' FaceBook ', label: 'Facebook cá nhân' } });
      expect(created.status).toBe(201);
      expect(created.body.data).toMatchObject({ channelCode: 'facebook', isActive: true, path: `/r/${a.referralCode}?c=facebook` });

      expect((await api('POST', '/me/links', { token: a.token, body: { channelCode: 'facebook', label: 'Trùng' } })).status).toBe(409);
      expect((await api('POST', '/me/links', { token: a.token, body: { channelCode: 'a b', label: 'Sai' } })).status).toBe(400);
      expect((await api('POST', '/me/links', { token: b.token, body: { channelCode: 'facebook', label: 'CTV khác dùng được' } })).status).toBe(201);

      expect((await api('GET', '/me/links', { token: a.token })).body.data).toHaveLength(1);
      const off = await api('PATCH', `/me/links/${created.body.data.id}`, { token: a.token, body: { isActive: false } });
      expect(off.body.data.isActive).toBe(false);
      expect((await api('PATCH', `/me/links/${created.body.data.id}`, { token: b.token, body: { isActive: true } })).status).toBe(404); // link của CTV khác
    });
  });

  // ═════════════════════════ Kiểm tra mã giới thiệu ═════════════════════════
  // Lượt bấm link, tương tác và thống kê đã tách sang service tracking (test ở BE/services/tracking).
  describe('kiểm tra mã giới thiệu', () => {
    const context = (body: object, key: string | null = INTERNAL_KEY) =>
      api('POST', '/internal/referrals/context', { body, headers: key ? { 'x-internal-key': key } : {} });

    it('GET /public/referrals/:code báo hợp lệ cho CTV còn hiệu lực; chữ hoa vẫn khớp', async () => {
      const a = await makeAffiliate();
      expect((await api('GET', `/public/referrals/${a.referralCode.toUpperCase()}`)).body.data).toEqual({ valid: true });
    });

    it('API bấm link không còn ở affiliate (đã chuyển sang tracking)', async () => {
      const a = await makeAffiliate();
      expect((await api('POST', '/public/referrals/click', { body: { code: a.referralCode, landingPath: '/r/x' } })).status).toBe(404);
    });

    it('nội bộ: mã hợp lệ trả CTV, link theo kênh và số ngày cookie; mã không phân biệt hoa thường', async () => {
      const a = await makeAffiliate();
      const link = (await api('POST', '/me/links', { token: a.token, body: { channelCode: 'tiktok', label: 'TikTok' } })).body.data;

      const withLink = await context({ code: a.referralCode.toUpperCase(), channel: 'TikTok' });
      expect(withLink.status).toBe(200);
      expect(withLink.body.data).toEqual({ valid: true, affiliateId: a.id, referralCode: a.referralCode, linkId: link.id, cookieDays: 30 });

      // Kênh chưa có link, hoặc không có kênh: vẫn hợp lệ, linkId null.
      expect((await context({ code: a.referralCode, channel: 'zalo' })).body.data).toMatchObject({ valid: true, linkId: null });
      expect((await context({ code: a.referralCode })).body.data).toMatchObject({ valid: true, linkId: null });

      // Link đã tắt thì không gắn.
      await api('PATCH', `/me/links/${link.id}`, { token: a.token, body: { isActive: false } });
      expect((await context({ code: a.referralCode, channel: 'tiktok' })).body.data).toMatchObject({ valid: true, linkId: null });
    });

    it('nội bộ: mã không tồn tại, CTV chưa duyệt, bị khóa, hợp đồng hết hạn hoặc chưa tới hạn đều là valid:false (vẫn 200)', async () => {
      const cases = [
        await makeAffiliate({ status: 'PENDING' }),
        await makeAffiliate({ status: 'SUSPENDED' }),
        await makeAffiliate({ start: day(-120), end: day(-30) }),
        await makeAffiliate({ start: day(10), end: day(100) }),
      ];
      for (const a of cases) {
        const r = await context({ code: a.referralCode });
        expect(r.status).toBe(200);
        expect(r.body.data).toEqual({ valid: false });
        expect((await api('GET', `/public/referrals/${a.referralCode}`)).body.data).toEqual({ valid: false });
      }
      expect((await context({ code: 'khongco123' })).body.data).toEqual({ valid: false });
    });

    it('nội bộ: cần khóa; dữ liệu sai bị từ chối', async () => {
      const a = await makeAffiliate();
      expect((await context({ code: a.referralCode }, null)).status).toBe(401);
      expect((await context({ code: a.referralCode }, 'sai-khoa-sai-khoa-sai-khoa-sai')).status).toBe(401);
      expect((await context({})).status).toBe(400);
      expect((await context({ code: a.referralCode, khac: 1 })).status).toBe(400);
    });
  });

  // ═════════════════════════ Ghi nhận CTV cho đơn hàng (API nội bộ) ═════════════════════════
  describe('API nội bộ: ghi nhận CTV cho đơn hàng', () => {
    const resolve = (body: object, key: string | null = INTERNAL_KEY) =>
      api('POST', '/internal/attribution/resolve', { body, headers: key ? { 'x-internal-key': key } : {} });
    const phoneOfCustomer = () => `09${digits(8)}`;

    it('tra CTV theo tài khoản đăng nhập (cho service khác); cần khóa nội bộ', async () => {
      const a = await makeAffiliate();
      const lookup = (userId: string, key: string | null = INTERNAL_KEY) =>
        api('GET', `/internal/affiliates/by-user/${userId}`, { headers: key ? { 'x-internal-key': key } : {} });
      const found = await lookup(a.userId);
      expect(found.status).toBe(200);
      expect(found.body.data).toEqual({ affiliateId: a.id, referralCode: a.referralCode, status: 'ACTIVE' });
      expect((await lookup(uuidv7())).status).toBe(404);
      expect((await lookup('abc')).status).toBe(400);
      expect((await lookup(a.userId, null)).status).toBe(401);
    });

    it('thiếu hoặc sai khóa nội bộ bị từ chối', async () => {
      expect((await resolve({ customerPhone: phoneOfCustomer() }, null)).status).toBe(401);
      expect((await resolve({ customerPhone: phoneOfCustomer() }, 'sai-khoa-sai-khoa-sai-khoa-1')).status).toBe(401);
    });

    it('mã nhập tay hợp lệ: gắn CTV, có hoa hồng, chốt tỷ lệ hiện tại', async () => {
      const a = await makeAffiliate({ rate: 1200 });
      const r = await resolve({ referralCode: a.referralCode.toUpperCase(), customerPhone: phoneOfCustomer() });
      expect(r.status).toBe(200);
      expect(r.body.data).toEqual({
        affiliateId: a.id, linkId: null, channelCode: null, referralCodeUsed: a.referralCode, attributionSource: 'CODE',
        isSelfPurchase: false, commissionEligible: true, commissionRateBps: 1200, reason: 'OK',
      });
    });

    it('chỉ có cookie: nguồn LINK, giữ kênh và link; mã nhập tay thắng cookie', async () => {
      const a = await makeAffiliate();
      const b = await makeAffiliate();
      const link = (await api('POST', '/me/links', { token: a.token, body: { channelCode: 'facebook', label: 'FB' } })).body.data;
      // Cookie đúng như API click trả về (gồm cả maxAgeDays), chuyển nguyên sang resolve.
      const cookie = { code: a.referralCode, channelCode: 'facebook', clickedAt: new Date(Date.now() - 86_400_000).toISOString(), maxAgeDays: 30 };

      const viaCookie = await resolve({ cookie, customerPhone: phoneOfCustomer() });
      expect(viaCookie.body.data).toMatchObject({ affiliateId: a.id, attributionSource: 'LINK', channelCode: 'facebook', linkId: link.id, commissionEligible: true });

      const typedWins = await resolve({ referralCode: b.referralCode, cookie, customerPhone: phoneOfCustomer() });
      expect(typedWins.body.data).toMatchObject({ affiliateId: b.id, attributionSource: 'CODE', referralCodeUsed: b.referralCode });
    });

    it('cookie quá 30 ngày bị bỏ qua: tính khách vãng lai', async () => {
      const a = await makeAffiliate();
      const r = await resolve({ cookie: { code: a.referralCode, clickedAt: new Date(Date.now() - 31 * 86_400_000).toISOString() }, customerPhone: phoneOfCustomer() });
      expect(r.body.data).toMatchObject({ affiliateId: null, referralCodeUsed: null, commissionEligible: false, reason: 'NO_AFFILIATE' });
    });

    it('CTV tự mua bằng SĐT của mình: giữ liên kết, không hoa hồng', async () => {
      const a = await makeAffiliate();
      const r = await resolve({ referralCode: a.referralCode, customerPhone: a.phone.replace('+84', '0') });
      expect(r.body.data).toMatchObject({ affiliateId: a.id, isSelfPurchase: true, commissionEligible: false, commissionRateBps: null, reason: 'SELF_PURCHASE' });
    });

    it('hợp đồng kiểm tra theo NGÀY ĐẶT HÀNG: đặt trước khi hết hạn vẫn được, sau khi hết hạn là vãng lai', async () => {
      const a = await makeAffiliate({ start: day(-120), end: day(-30) });
      const during = await resolve({ referralCode: a.referralCode, customerPhone: phoneOfCustomer(), orderedAt: new Date(Date.now() - 60 * 86_400_000).toISOString() });
      expect(during.body.data).toMatchObject({ affiliateId: a.id, commissionEligible: true, reason: 'OK' });

      const after = await resolve({ referralCode: a.referralCode, customerPhone: phoneOfCustomer() });
      expect(after.body.data).toMatchObject({ affiliateId: null, commissionEligible: false, reason: 'OUT_OF_CONTRACT', referralCodeUsed: a.referralCode });
    });

    it('CTV bị khóa, chưa duyệt, mã không tồn tại; dữ liệu sai', async () => {
      const suspended = await makeAffiliate({ status: 'SUSPENDED' });
      expect((await resolve({ referralCode: suspended.referralCode, customerPhone: phoneOfCustomer() })).body.data.reason).toBe('NOT_ACTIVE');
      expect((await resolve({ referralCode: 'khongco123', customerPhone: phoneOfCustomer() })).body.data.reason).toBe('NO_AFFILIATE');
      expect((await resolve({ referralCode: suspended.referralCode, customerPhone: '123' })).status).toBe(400);
      expect((await resolve({ customerPhone: phoneOfCustomer(), cookie: { code: 'abc', clickedAt: 'khong-phai-ngay' } })).status).toBe(400);
    });
  });

  // ═════════════════════════ Hoa hồng theo sự kiện đơn hàng (RabbitMQ thật) ═════════════════════════
  describe('hoa hồng theo sự kiện đơn hàng', () => {
    it('đơn đặt: tạo ESTIMATED = 10% giá sản phẩm (không tính ship), phát sự kiện, xử lý lặp không tạo trùng', async () => {
      const a = await makeAffiliate({ rate: 1000 });
      const placed = placedEvent({ affiliateId: a.id, rate: 1000, subtotal: 610_000 });
      await publish(placed);
      const c = await waitCommission(placed.payload.orderId, 'ESTIMATED');
      expect(c).toMatchObject({ orderCode: placed.payload.code, affiliateId: a.id, rateBps: 1000, baseAmount: 610_000n, amount: 61_000n });
      expect(await outboxCount('commission', c.id)).toBe(1);

      // Cùng một sự kiện gửi lặp, và một sự kiện khác cùng đơn: vẫn chỉ một hoa hồng, một sự kiện phát ra.
      await publisher.publish(placed);
      const sameOrder = placedEvent({ orderId: placed.payload.orderId, code: placed.payload.code, affiliateId: a.id, rate: 1000, subtotal: 610_000 });
      await publish(sameOrder);
      await waitProcessed(sameOrder.id);
      expect(await prisma.commission.count({ where: { orderId: placed.payload.orderId } })).toBe(1);
      expect(await outboxCount('commission', c.id)).toBe(1);
    });

    it('đơn dùng mã giảm giá: hoa hồng tính trên giá sau giảm (không tính phần shop đã giảm cho khách)', async () => {
      const a = await makeAffiliate({ rate: 1000 });
      const placed = placedEvent({ affiliateId: a.id, rate: 1000, subtotal: 500_000, discount: 50_000 });
      await publish(placed);
      expect(await waitCommission(placed.payload.orderId)).toMatchObject({ baseAmount: 450_000n, amount: 45_000n });
      // giảm lớn hơn giá sản phẩm (không xảy ra ở ordering) cũng không ra cơ sở âm
      const odd = placedEvent({ affiliateId: a.id, rate: 1000, subtotal: 100_000, discount: 150_000 });
      await publish(odd);
      expect(await waitCommission(odd.payload.orderId)).toMatchObject({ baseAmount: 0n, amount: 0n });
    });

    it('làm tròn xuống và chốt tỷ lệ tại thời điểm đặt (đổi tỷ lệ sau đó không ảnh hưởng)', async () => {
      const a = await makeAffiliate({ rate: 1000 });
      const placed = placedEvent({ affiliateId: a.id, rate: 1000, subtotal: 333 });
      await publish(placed);
      expect((await waitCommission(placed.payload.orderId)).amount).toBe(33n); // floor(33,3)

      await api('PATCH', `/affiliates/${a.id}`, { token: adminToken(), body: { commissionRateBps: 2000 } });
      expect((await commissionOf(placed.payload.orderId))?.rateBps).toBe(1000);
    });

    it('khách vãng lai, tự mua, hoặc CTV không tồn tại: không có hoa hồng', async () => {
      const a = await makeAffiliate();
      const guest = placedEvent({ affiliateId: null, rate: null, subtotal: 500_000 });
      const self = placedEvent({ affiliateId: a.id, rate: null, subtotal: 500_000, self: true });
      const ghost = placedEvent({ affiliateId: uuidv7(), rate: 1000, subtotal: 500_000 });
      await publish(guest, self, ghost);
      for (const e of [guest, self, ghost]) await waitProcessed(e.id);
      for (const e of [guest, self, ghost]) expect(await commissionOf(e.payload.orderId)).toBeNull();
    });

    it('đơn hoàn tất: khách xác nhận hoặc admin chuyển => CONFIRMED, ghi ai xác nhận; xử lý lặp không đổi', async () => {
      const a = await makeAffiliate();
      const byCustomer = placedEvent({ affiliateId: a.id, rate: 1000, subtotal: 200_000 });
      const byAdmin = placedEvent({ affiliateId: a.id, rate: 1000, subtotal: 300_000 });
      // Gửi liền nhau: consumer xử lý tuần tự nên COMPLETED không vượt mặt placed.
      const done1 = statusEvent(byCustomer, 'COMPLETED', 'CUSTOMER');
      const done2 = statusEvent(byAdmin, 'COMPLETED', 'ADMIN');
      await publish(byCustomer, done1, byAdmin, done2, statusEvent(byCustomer, 'DELIVERED'));

      const c1 = await waitCommission(byCustomer.payload.orderId, 'CONFIRMED');
      const c2 = await waitCommission(byAdmin.payload.orderId, 'CONFIRMED');
      expect(c1.confirmedBy).toBe(1); // CUSTOMER
      expect(c2.confirmedBy).toBe(2); // ADMIN
      expect(c1.confirmedAt).toBeTruthy();
      expect(await outboxCount('commission', c1.id)).toBe(2); // ESTIMATED, CONFIRMED

      await publisher.publish(done1); // gửi lặp
      await waitProcessed(done1.id);
      expect(await outboxCount('commission', c1.id)).toBe(2);
    });

    it('đơn hủy hoặc hoàn => CANCELLED; hoa hồng đã PAID thì không tự đổi', async () => {
      const a = await makeAffiliate();
      const cancelled = placedEvent({ affiliateId: a.id, rate: 1000, subtotal: 100_000 });
      const returned = placedEvent({ affiliateId: a.id, rate: 1000, subtotal: 100_000 });
      await publish(cancelled, statusEvent(cancelled, 'CANCELLED'), returned, statusEvent(returned, 'COMPLETED', 'CUSTOMER'), statusEvent(returned, 'RETURNED'));
      const c = await waitCommission(cancelled.payload.orderId, 'CANCELLED');
      expect(c).toMatchObject({ cancelReason: 'Đơn bị hủy' });
      expect(c.cancelledAt).toBeTruthy();
      expect(await waitCommission(returned.payload.orderId, 'CANCELLED')).toMatchObject({ cancelReason: 'Đơn bị hoàn' });

      // Đã chi trả rồi mới bị hoàn: giữ nguyên PAID, chờ admin xử lý tay.
      const paid = placedEvent({ affiliateId: a.id, rate: 1000, subtotal: 100_000 });
      await publish(paid, statusEvent(paid, 'COMPLETED', 'CUSTOMER'));
      await waitCommission(paid.payload.orderId, 'CONFIRMED');
      expect((await api('POST', '/payouts', { token: adminToken(), body: { affiliateId: a.id } })).status).toBe(201);
      const back = statusEvent(paid, 'RETURNED');
      await publish(back);
      await waitProcessed(back.id);
      expect((await commissionOf(paid.payload.orderId))?.status).toBe(CommissionStatusCodec.toCode('PAID'));
      // ...và ghi một khoản trừ chờ (chi tiết ở nhóm "đơn hoàn sau khi hoa hồng đã chi trả" bên dưới); đơn hủy/hoàn trước khi chi thì không có.
      expect(await prisma.adjustment.count({ where: { orderId: paid.payload.orderId } })).toBe(1);
      expect(await prisma.adjustment.count({ where: { orderId: { in: [cancelled.payload.orderId, returned.payload.orderId] } } })).toBe(0);
    });

    it('admin xác nhận thủ công hoa hồng ESTIMATED (sau khi CSKH xử lý); chỉ xác nhận được từ ESTIMATED', async () => {
      const a = await makeAffiliate();
      const placed = placedEvent({ affiliateId: a.id, rate: 1000, subtotal: 400_000 });
      await publish(placed);
      const c = await waitCommission(placed.payload.orderId, 'ESTIMATED');
      const admin = adminToken();

      const ok = await api('PATCH', `/commissions/${c.id}/confirm`, { token: admin });
      expect(ok.status).toBe(200);
      expect(ok.body.data).toMatchObject({ status: 'CONFIRMED', confirmedBy: 'ADMIN', amount: 40_000 });
      expect((await api('PATCH', `/commissions/${c.id}/confirm`, { token: admin })).status).toBe(422);
      expect(await outboxCount('commission', c.id)).toBe(2);

      const cancelled = placedEvent({ affiliateId: a.id, rate: 1000, subtotal: 100_000 });
      await publish(cancelled, statusEvent(cancelled, 'CANCELLED'));
      const cc = await waitCommission(cancelled.payload.orderId, 'CANCELLED');
      expect((await api('PATCH', `/commissions/${cc.id}/confirm`, { token: admin })).status).toBe(422);
      expect((await api('PATCH', `/commissions/${uuidv7()}/confirm`, { token: admin })).status).toBe(404);
    });
  });

  // ═════════════════════════ Chi trả và xem của CTV ═════════════════════════
  // ═════════════════════════ Đơn hoàn sau khi hoa hồng đã chi trả ═════════════════════════
  describe('đơn hoàn sau khi hoa hồng đã chi trả (khoản trừ vào đợt chi sau)', () => {
    const admin = () => adminToken();
    /** Đơn đã hoàn tất và đã được chi trả (một đợt chi riêng). Trả về sự kiện đặt đơn. */
    async function paidOrder(a: { id: string }, subtotal: number) {
      const o = placedEvent({ affiliateId: a.id, rate: 1000, subtotal });
      await publish(o, statusEvent(o, 'COMPLETED', 'CUSTOMER'));
      await waitCommission(o.payload.orderId, 'CONFIRMED');
      expect((await api('POST', '/payouts', { token: admin(), body: { affiliateId: a.id } })).status).toBe(201);
      return o;
    }
    /** Đơn đã hoàn tất, hoa hồng CONFIRMED, chưa chi. */
    async function confirmedOrder(a: { id: string }, subtotal: number) {
      const o = placedEvent({ affiliateId: a.id, rate: 1000, subtotal });
      await publish(o, statusEvent(o, 'COMPLETED', 'CUSTOMER'));
      await waitCommission(o.payload.orderId, 'CONFIRMED');
      return o;
    }
    async function returnOrder(o: EventEnvelope<'ordering.order.placed'>) {
      const ev = statusEvent(o, 'RETURNED');
      await publish(ev);
      await waitProcessed(ev.id);
    }
    const adjustmentOf = (o: EventEnvelope<'ordering.order.placed'>) => prisma.adjustment.findFirstOrThrow({ where: { orderId: o.payload.orderId } });
    const payoutNow = (a: { id: string }) => api('POST', '/payouts', { token: admin(), body: { affiliateId: a.id } });

    it('hoàn sau khi đã chi: hoa hồng giữ PAID, tạo đúng một khoản trừ chờ; sự kiện gửi lặp không tạo thêm', async () => {
      const a = await makeAffiliate();
      const o = await paidOrder(a, 100_000);
      await returnOrder(o);

      expect((await commissionOf(o.payload.orderId))?.status).toBe(CommissionStatusCodec.toCode('PAID'));
      const adj = await adjustmentOf(o);
      expect(adj).toMatchObject({ amount: 10_000n, orderCode: o.payload.code, affiliateId: a.id, status: AdjustmentStatusCodec.toCode('PENDING'), appliedPayoutId: null });
      expect(adj.reason).toContain('hoàn');

      await returnOrder(o); // sự kiện hoàn khác (id khác) cho cùng đơn
      expect(await prisma.adjustment.count({ where: { orderId: o.payload.orderId } })).toBe(1);
    });

    it('CTV thấy khoản trừ, tổng hợp và hoa hồng liên quan; admin lọc theo CTV và trạng thái', async () => {
      const a = await makeAffiliate();
      const o = await paidOrder(a, 100_000);
      await returnOrder(o);

      const mine = await api('GET', '/me/adjustments', { token: a.token });
      expect(mine.status).toBe(200);
      expect(mine.body.data).toHaveLength(1);
      expect(mine.body.data[0]).toMatchObject({ orderCode: o.payload.code, amount: 10_000, status: 'PENDING', appliedPayoutId: null });

      const summary = await api('GET', '/me/commissions/summary', { token: a.token });
      expect(summary.body.data.pendingAdjustments).toEqual({ count: 1, amount: 10_000 });
      expect(summary.body.data.byStatus.PAID.amount).toBe(10_000); // hoa hồng đã chi vẫn ghi đúng lịch sử

      const comm = await api('GET', '/me/commissions', { token: a.token });
      expect(comm.body.data[0].adjustment).toMatchObject({ status: 'PENDING', amount: 10_000 });

      const list = await api('GET', `/adjustments?filter[affiliateId]=${a.id}&filter[status]=PENDING`, { token: admin() });
      expect(list.status).toBe(200);
      expect(list.body.data).toHaveLength(1);
      expect(list.body.data[0].id).toBe(mine.body.data[0].id);
      expect((await api('GET', `/adjustments?filter[affiliateId]=${a.id}&filter[status]=APPLIED`, { token: admin() })).body.data).toHaveLength(0);
    });

    it('đợt chi kế tiếp tự trừ khoản trừ: thực chuyển = hoa hồng - khoản trừ; khoản trừ thành APPLIED gắn đợt chi; đối soát khớp', async () => {
      const a = await makeAffiliate();
      const o1 = await paidOrder(a, 100_000);
      await returnOrder(o1);
      const o2 = await confirmedOrder(a, 300_000); // hoa hồng 30.000

      const p = await payoutNow(a);
      expect(p.status).toBe(201);
      expect(p.body.data).toMatchObject({ totalAmount: 20_000, adjustmentAmount: 10_000 });
      expect(p.body.data.commissions).toEqual([expect.objectContaining({ orderCode: o2.payload.code, amount: 30_000 })]);
      expect(p.body.data.adjustments).toEqual([expect.objectContaining({ orderCode: o1.payload.code, amount: 10_000 })]);

      const adj = await adjustmentOf(o1);
      expect(adj).toMatchObject({ status: AdjustmentStatusCodec.toCode('APPLIED'), appliedPayoutId: p.body.data.id });
      expect(adj.appliedAt).not.toBeNull();

      const recon = await prisma.$queryRawUnsafe<Array<{ diff: bigint }>>(
        `SELECT (coalesce((SELECT sum(amount) FROM commissions WHERE payout_id = p.id), 0) - coalesce((SELECT sum(amount) FROM adjustments WHERE applied_payout_id = p.id), 0)) - p.total_amount AS diff
           FROM payouts p WHERE p.id = ?`, p.body.data.id,
      );
      expect(Number(recon[0].diff)).toBe(0);

      expect((await api('GET', '/me/commissions/summary', { token: a.token })).body.data.pendingAdjustments).toEqual({ count: 0, amount: 0 });
      // Đã trừ rồi thì không miễn trừ được nữa và không trừ lần hai.
      expect((await api('POST', `/adjustments/${adj.id}/waive`, { token: admin(), body: { reason: 'Muộn rồi' } })).status).toBe(422);
      const o3 = await confirmedOrder(a, 100_000);
      expect((await payoutNow(a)).body.data).toMatchObject({ totalAmount: 10_000, adjustmentAmount: 0 });
      expect(o3.payload.orderId).toBeTruthy();
    });

    it('khoản trừ lớn hơn hoa hồng của đợt thì giữ lại cho đợt sau (không chuyển tiền âm)', async () => {
      const a = await makeAffiliate();
      const o1 = await paidOrder(a, 500_000);
      await returnOrder(o1); // khoản trừ 50.000
      await confirmedOrder(a, 200_000); // hoa hồng 20.000 < 50.000

      const first = await payoutNow(a);
      expect(first.body.data).toMatchObject({ totalAmount: 20_000, adjustmentAmount: 0 });
      expect((await adjustmentOf(o1)).status).toBe(AdjustmentStatusCodec.toCode('PENDING'));
      expect((await api('GET', '/me/commissions/summary', { token: a.token })).body.data.pendingAdjustments).toEqual({ count: 1, amount: 50_000 });

      await confirmedOrder(a, 600_000); // hoa hồng 60.000 >= 50.000
      const second = await payoutNow(a);
      expect(second.body.data).toMatchObject({ totalAmount: 10_000, adjustmentAmount: 50_000 });
      expect((await adjustmentOf(o1)).status).toBe(AdjustmentStatusCodec.toCode('APPLIED'));
    });

    it('trừ theo thứ tự cũ nhất trước, trọn từng khoản khi còn đủ tiền', async () => {
      const a = await makeAffiliate();
      const oA = await paidOrder(a, 300_000);
      await returnOrder(oA); // khoản trừ A = 30.000 (cũ hơn)
      const oB = await paidOrder(a, 100_000);
      await returnOrder(oB); // khoản trừ B = 10.000
      await confirmedOrder(a, 350_000); // hoa hồng 35.000

      const p = await payoutNow(a);
      // A (30.000) trừ được; B (10.000) lớn hơn phần còn lại (5.000) nên để đợt sau.
      expect(p.body.data).toMatchObject({ totalAmount: 5_000, adjustmentAmount: 30_000 });
      expect((await adjustmentOf(oA)).status).toBe(AdjustmentStatusCodec.toCode('APPLIED'));
      expect((await adjustmentOf(oB)).status).toBe(AdjustmentStatusCodec.toCode('PENDING'));
    });

    it('khoản trừ bù đúng hết hoa hồng: đợt chi thực chuyển 0 đồng vẫn tất toán hoa hồng', async () => {
      const a = await makeAffiliate();
      const o1 = await paidOrder(a, 100_000);
      await returnOrder(o1); // khoản trừ 10.000
      const o2 = await confirmedOrder(a, 100_000); // hoa hồng 10.000

      const p = await payoutNow(a);
      expect(p.status).toBe(201);
      expect(p.body.data).toMatchObject({ totalAmount: 0, adjustmentAmount: 10_000 });
      expect((await commissionOf(o2.payload.orderId))?.status).toBe(CommissionStatusCodec.toCode('PAID'));
      expect((await adjustmentOf(o1)).status).toBe(AdjustmentStatusCodec.toCode('APPLIED'));
    });

    it('admin miễn trừ: cần lý do, chỉ miễn được khoản đang chờ, ghi người miễn; đợt chi sau không trừ nữa', async () => {
      const a = await makeAffiliate();
      const o1 = await paidOrder(a, 100_000);
      await returnOrder(o1);
      const adj = await adjustmentOf(o1);
      const adminId = uuidv7();
      const t = tokenFor(adminId, 'ADMIN', 'admin-waive@example.com');

      expect((await api('POST', `/adjustments/${adj.id}/waive`, { token: t, body: {} })).status).toBe(400); // thiếu lý do
      expect((await api('POST', `/adjustments/${adj.id}/waive`, { token: a.token, body: { reason: 'Tự miễn cho mình' } })).status).toBe(403);
      const ok = await api('POST', `/adjustments/${adj.id}/waive`, { token: t, body: { reason: 'Công ty chịu khoản này' } });
      expect(ok.status).toBe(200);
      expect(ok.body.data).toMatchObject({ status: 'WAIVED', waivedBy: adminId, waiveReason: 'Công ty chịu khoản này' });
      expect((await api('POST', `/adjustments/${adj.id}/waive`, { token: t, body: { reason: 'Miễn lần hai' } })).status).toBe(422);
      expect((await api('POST', `/adjustments/${uuidv7()}/waive`, { token: t, body: { reason: 'Không có' } })).status).toBe(404);

      await confirmedOrder(a, 100_000);
      expect((await payoutNow(a)).body.data).toMatchObject({ totalAmount: 10_000, adjustmentAmount: 0 });
      expect((await api('GET', '/me/commissions/summary', { token: a.token })).body.data.pendingAdjustments).toEqual({ count: 0, amount: 0 });
    });

    it('đơn hoàn TRƯỚC khi chi: hoa hồng bị hủy như cũ, không phát sinh khoản trừ', async () => {
      const a = await makeAffiliate();
      const o = await confirmedOrder(a, 100_000); // CONFIRMED, chưa chi
      await returnOrder(o);
      expect((await commissionOf(o.payload.orderId))?.status).toBe(CommissionStatusCodec.toCode('CANCELLED'));
      expect(await prisma.adjustment.count({ where: { orderId: o.payload.orderId } })).toBe(0);
    });

    it('phân quyền: admin xem và miễn trừ, CTV chỉ xem khoản của mình', async () => {
      const a = await makeAffiliate();
      const b = await makeAffiliate();
      const o = await paidOrder(a, 100_000);
      await returnOrder(o);
      const adj = await adjustmentOf(o);

      expect((await api('GET', '/adjustments')).status).toBe(401);
      expect((await api('GET', '/adjustments', { token: a.token })).status).toBe(403);
      expect((await api('GET', '/me/adjustments', { token: admin() })).status).toBe(403);
      expect((await api('GET', `/adjustments/${adj.id}`, { token: admin() })).body.data).toMatchObject({ orderCode: o.payload.code, status: 'PENDING' });
      expect((await api('GET', `/me/adjustments/${adj.id}`, { token: a.token })).status).toBe(200);
      expect((await api('GET', `/me/adjustments/${adj.id}`, { token: b.token })).status).toBe(404); // của CTV khác
      expect((await api('GET', '/me/adjustments', { token: b.token })).body.data).toHaveLength(0);
    });
  });

  describe('chi trả hoa hồng', () => {
    it('gom hoa hồng đã xác nhận thành một đợt: PAID, tổng đúng, phát sự kiện; chi lần hai bị từ chối', async () => {
      const a = await makeAffiliate();
      const o1 = placedEvent({ affiliateId: a.id, rate: 1000, subtotal: 610_000 }); // 61.000
      const o2 = placedEvent({ affiliateId: a.id, rate: 1000, subtotal: 870_000 }); // 87.000
      const o3 = placedEvent({ affiliateId: a.id, rate: 1000, subtotal: 500_000 }); // chưa xác nhận
      await publish(o1, statusEvent(o1, 'COMPLETED', 'CUSTOMER'), o2, statusEvent(o2, 'COMPLETED', 'ADMIN'), o3);
      const c1 = await waitCommission(o1.payload.orderId, 'CONFIRMED');
      const c2 = await waitCommission(o2.payload.orderId, 'CONFIRMED');
      const c3 = await waitCommission(o3.payload.orderId, 'ESTIMATED');
      const admin = adminToken();

      expect((await api('POST', '/payouts', { token: admin, body: { affiliateId: uuidv7() } })).status).toBe(404); // CTV không tồn tại
      expect((await api('POST', '/payouts', { token: admin, body: { affiliateId: a.id, commissionIds: [c3.id] } })).status).toBe(422); // chưa xác nhận
      const other = await makeAffiliate();
      expect((await api('POST', '/payouts', { token: admin, body: { affiliateId: other.id, commissionIds: [c1.id] } })).status).toBe(422); // của CTV khác
      expect((await api('POST', '/payouts', { token: admin, body: { affiliateId: a.id, commissionIds: [] } })).status).toBe(400);

      const adminUserId = uuidv7();
      const r = await api('POST', '/payouts', { token: tokenFor(adminUserId, 'ADMIN'), body: { affiliateId: a.id, paymentReference: 'IT-VCB-001', note: 'Đợt thử' } });
      expect(r.status).toBe(201);
      expect(r.body.data).toMatchObject({ affiliateId: a.id, totalAmount: 148_000, paymentReference: 'IT-VCB-001', createdBy: adminUserId });
      expect(r.body.data.commissions.map((c: any) => c.orderCode).sort()).toEqual([o1.payload.code, o2.payload.code].sort());

      const paid = await prisma.commission.findMany({ where: { payoutId: r.body.data.id } });
      expect(paid).toHaveLength(2);
      expect(paid.every((c) => c.status === CommissionStatusCodec.toCode('PAID') && c.paidAt)).toBe(true);
      expect((await commissionOf(o3.payload.orderId))?.status).toBe(CommissionStatusCodec.toCode('ESTIMATED')); // không bị đụng tới
      expect(await outboxCount('commission', c1.id)).toBe(3); // ESTIMATED, CONFIRMED, PAID
      expect(await outboxCount('commission', c2.id)).toBe(3);

      expect((await api('POST', '/payouts', { token: admin, body: { affiliateId: a.id } })).status).toBe(422); // không còn gì để chi
      expect((await api('POST', '/payouts', { token: admin, body: { affiliateId: a.id, commissionIds: [c1.id] } })).status).toBe(422); // đã chi

      // Đối soát: tổng đợt chi bằng tổng hoa hồng trong đợt.
      const sum = await prisma.$queryRawUnsafe<Array<{ diff: bigint }>>(
        `SELECT p.total_amount - coalesce(sum(c.amount), 0) AS diff FROM payouts p LEFT JOIN commissions c ON c.payout_id = p.id WHERE p.id = ? GROUP BY p.id`, r.body.data.id,
      );
      expect(Number(sum[0].diff)).toBe(0);
    });

    it('báo cáo theo khoảng ngày: cần ADMIN, kiểm tra tham số, số liệu khớp hoa hồng và đợt chi vừa tạo', async () => {
      const today = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
      const report = (f: string, t: string, token = adminToken()) => api('GET', `/commissions/report?from=${f}&to=${t}`, { token });
      expect((await api('GET', `/commissions/report?from=${today}&to=${today}`)).status).toBe(401);
      expect((await report(today, today, tokenFor(uuidv7(), 'AFFILIATE'))).status).toBe(403);
      for (const [f, t] of [['2026-02-30', today], ['abc', today], [today, '2026-13-01'], ['2026-06-02', '2026-06-01'], ['2024-01-01', '2026-01-01']]) {
        expect((await report(f, t)).status, `${f}..${t}`).toBe(400);
      }
      expect((await api('GET', '/commissions/report', { token: adminToken() })).status).toBe(400);

      const before = (await report(today, today)).body.data;
      const a = await makeAffiliate();
      const big = placedEvent({ affiliateId: a.id, rate: 1000, subtotal: 5_000_000_000 }); // 500.000.000 để chắc chắn đứng đầu bảng
      const cancelledOrder = placedEvent({ affiliateId: a.id, rate: 1000, subtotal: 100_000 });
      await publish(big, statusEvent(big, 'COMPLETED', 'CUSTOMER'), cancelledOrder);
      const c = await waitCommission(big.payload.orderId, 'CONFIRMED');
      await waitCommission(cancelledOrder.payload.orderId, 'ESTIMATED');
      expect((await api('POST', '/payouts', { token: adminToken(), body: { affiliateId: a.id, commissionIds: [c.id] } })).status).toBe(201);

      const after = (await report(today, today)).body.data;
      expect(after.range).toEqual({ from: today, to: today, days: 1 });
      expect(after.commissions.count - before.commissions.count).toBe(2);
      expect(after.commissions.amount - before.commissions.amount).toBe(500_000_000 + 10_000);
      expect(after.commissions.byStatus.PAID.amount - before.commissions.byStatus.PAID.amount).toBe(500_000_000);
      expect(after.commissions.byStatus.ESTIMATED.count - before.commissions.byStatus.ESTIMATED.count).toBe(1);
      expect(after.payouts.count - before.payouts.count).toBe(1);
      expect(after.payouts.paidAmount - before.payouts.paidAmount).toBe(500_000_000);
      expect(after.affiliates.registered - before.affiliates.registered).toBeGreaterThanOrEqual(1);
      expect(after.topAffiliates.length).toBeLessThanOrEqual(10);
      expect(after.topAffiliates[0]).toMatchObject({ affiliateId: a.id, commissions: 2, amount: 500_010_000, fullName: expect.any(String), referralCode: expect.any(String) });

      const past = (await report('2020-01-01', '2020-01-31')).body.data; // khoảng không có dữ liệu
      expect(past).toMatchObject({ commissions: { count: 0, amount: 0 }, payouts: { count: 0, paidAmount: 0 }, topAffiliates: [] });
    });

    it('hai admin chi trả song song: chỉ một đợt được tạo', async () => {
      const a = await makeAffiliate();
      const o = placedEvent({ affiliateId: a.id, rate: 1000, subtotal: 100_000 });
      await publish(o, statusEvent(o, 'COMPLETED', 'CUSTOMER'));
      await waitCommission(o.payload.orderId, 'CONFIRMED');
      const results = await Promise.all([1, 2, 3].map(() => api('POST', '/payouts', { token: adminToken(), body: { affiliateId: a.id } })));
      expect(results.filter((r) => r.status === 201)).toHaveLength(1);
      expect(await prisma.payout.count({ where: { affiliateId: a.id } })).toBe(1);
    });

    it('CTV chỉ thấy hoa hồng và đợt chi trả của chính mình; tổng hợp theo trạng thái', async () => {
      const a = await makeAffiliate();
      const b = await makeAffiliate();
      const oa = placedEvent({ affiliateId: a.id, rate: 1000, subtotal: 200_000 });
      const oa2 = placedEvent({ affiliateId: a.id, rate: 1000, subtotal: 300_000 });
      const ob = placedEvent({ affiliateId: b.id, rate: 1000, subtotal: 900_000 });
      await publish(oa, statusEvent(oa, 'COMPLETED', 'CUSTOMER'), oa2, ob);
      const ca = await waitCommission(oa.payload.orderId, 'CONFIRMED');
      await waitCommission(oa2.payload.orderId, 'ESTIMATED');
      const cb = await waitCommission(ob.payload.orderId, 'ESTIMATED');

      const mine = await api('GET', '/me/commissions?sort=orderCode', { token: a.token });
      expect(mine.status).toBe(200);
      expect(mine.body.data.map((c: any) => c.orderCode).sort()).toEqual([oa.payload.code, oa2.payload.code].sort());
      expect(JSON.stringify(mine.body)).not.toMatch(/"(customer\w*|phone|address\w*|ship\w*)":/i); // không có trường nào về khách
      expect((await api('GET', `/me/commissions?filter[status]=CONFIRMED`, { token: a.token })).body.data).toHaveLength(1);
      expect((await api('GET', `/me/commissions/${ca.id}`, { token: a.token })).body.data.id).toBe(ca.id);
      expect((await api('GET', `/me/commissions/${cb.id}`, { token: a.token })).status).toBe(404); // của CTV khác

      const summary = await api('GET', '/me/commissions/summary', { token: a.token });
      expect(summary.body.data).toEqual({
        byStatus: { ESTIMATED: { count: 1, amount: 30_000 }, CONFIRMED: { count: 1, amount: 20_000 }, PAID: { count: 0, amount: 0 }, CANCELLED: { count: 0, amount: 0 } },
        payable: 20_000, pendingAdjustments: { count: 0, amount: 0 },
      });

      const payout = (await api('POST', '/payouts', { token: adminToken(), body: { affiliateId: a.id } })).body.data;
      const myPayouts = await api('GET', '/me/payouts', { token: a.token });
      expect(myPayouts.body.data.map((p: any) => p.id)).toEqual([payout.id]);
      expect((await api('GET', `/me/payouts/${payout.id}`, { token: a.token })).body.data.commissions).toHaveLength(1);
      expect((await api('GET', `/me/payouts/${payout.id}`, { token: b.token })).status).toBe(404);
      expect((await api('GET', '/me/payouts', { token: b.token })).body.data).toEqual([]);
      expect((await api('GET', '/me/commissions/summary', { token: a.token })).body.data.byStatus.PAID).toEqual({ count: 1, amount: 20_000 });

      // Admin xem toàn bộ, lọc theo CTV và trạng thái.
      const all = await api('GET', `/commissions?filter[affiliateId]=${a.id}&filter[status]=PAID`, { token: adminToken() });
      expect(all.body.data.map((c: any) => c.id)).toEqual([ca.id]);
      expect((await api('GET', `/payouts?filter[affiliateId]=${a.id}`, { token: adminToken() })).body.meta.pagination.total).toBe(1);
    });
  });

  describe('cấu hình chương trình CTV (admin)', () => {
    it('cần ADMIN: không token 401, CTV 403', async () => {
      expect((await api('GET', '/affiliate-settings')).status).toBe(401);
      expect((await api('GET', '/affiliate-settings', { token: tokenFor(uuidv7(), 'AFFILIATE') })).status).toBe(403);
      expect((await api('PATCH', '/affiliate-settings/cookie_days', { token: tokenFor(uuidv7(), 'AFFILIATE'), body: { value: 7 } })).status).toBe(403);
    });

    it('chỉ liệt kê khóa có tác dụng (cookie_days, default_rate_bps, min_payout_amount); đổi có hiệu lực ngay và ghi người sửa', async () => {
      const admin = adminToken();
      const list = (await api('GET', '/affiliate-settings', { token: admin })).body.data;
      expect(list.map((x: any) => x.key)).toEqual(['cookie_days', 'default_rate_bps', 'min_payout_amount']);
      const original = list.find((x: any) => x.key === 'cookie_days').value ?? 30;
      const adminId = uuidv7();
      const r = await api('PATCH', '/affiliate-settings/cookie_days', { token: tokenFor(adminId, 'ADMIN'), body: { value: 45 } });
      expect(r.status).toBe(200);
      expect(r.body.data).toMatchObject({ key: 'cookie_days', value: 45, updatedBy: adminId });
      expect((await api('GET', '/affiliate-settings', { token: admin })).body.data.find((x: any) => x.key === 'cookie_days').value).toBe(45);
      await api('PATCH', '/affiliate-settings/cookie_days', { token: admin, body: { value: original } });
    });

    it('tỷ lệ mặc định áp cho CTV đăng ký mới và khi duyệt không chỉ định tỷ lệ', async () => {
      const admin = adminToken();
      const before = (await api('GET', '/affiliate-settings', { token: admin })).body.data.find((x: any) => x.key === 'default_rate_bps').value;
      expect((await api('PATCH', '/affiliate-settings/default_rate_bps', { token: admin, body: { value: 700 } })).status).toBe(200);
      try {
        const t = tokenFor(uuidv7(), 'AFFILIATE');
        await uploadCards(t);
        const created = await api('POST', '/me/affiliate', { token: t, body: { fullName: 'Test Mặc Định', phone: `09${digits(8)}`, idNumber: idNo() } });
        expect(created.status).toBe(201);
        affiliateIds.push(created.body.data.id); // dọn sau test, không để lại CTV "Test Mặc Định" trong database
        expect(created.body.data.commissionRateBps).toBe(700);
        await api('PATCH', '/affiliate-settings/default_rate_bps', { token: admin, body: { value: 800 } });
        const approved = await api('POST', `/affiliates/${created.body.data.id}/approve`, { token: admin, body: { contractStart: '2026-01-01' } });
        expect(approved.status).toBe(200);
        expect(approved.body.data.commissionRateBps).toBe(800);
      } finally {
        await api('PATCH', '/affiliate-settings/default_rate_bps', { token: admin, body: { value: before ?? 1000 } });
      }
    });

    it('từ chối khóa lạ, giá trị sai kiểu hoặc ngoài giới hạn', async () => {
      const admin = adminToken();
      for (const value of [-1, 5001, 1.5, '10']) {
        expect((await api('PATCH', '/affiliate-settings/default_rate_bps', { token: admin, body: { value } })).status, String(value)).toBe(400);
      }
      expect((await api('PATCH', '/affiliate-settings/khong.co', { token: admin, body: { value: 1 } })).status).toBe(404);
      for (const value of [0, 366, 1.5, '30', -1]) {
        expect((await api('PATCH', '/affiliate-settings/cookie_days', { token: admin, body: { value } })).status, String(value)).toBe(400);
      }
      expect((await api('PATCH', '/affiliate-settings/cookie_days', { token: admin, body: {} })).status).toBe(400);
    });
  });

  // ═════════════════════════ CTV yêu cầu rút hoa hồng ═════════════════════════
  describe('yêu cầu rút hoa hồng', () => {
    const setMin = async (value: number) => expect((await api('PATCH', '/affiliate-settings/min_payout_amount', { token: adminToken(), body: { value } })).status).toBe(200);
    const withBank = async (over: Parameters<typeof makeAffiliate>[0] = {}) => {
      const a = await makeAffiliate(over);
      await prisma.affiliate.update({ where: { id: a.id }, data: { bankName: 'Vietcombank', bankAccountNo: '0011223344', bankAccountHolder: 'NGUYEN VAN A' } });
      return a;
    };
    /** Cấp hoa hồng trực tiếp trong DB (đúng các ràng buộc trạng thái: PAID có đợt chi, CANCELLED có mốc hủy). */
    const confirmed = async (affiliateId: string, amount: number, status: 'CONFIRMED' | 'PAID' | 'CANCELLED' = 'CONFIRMED') => {
      const now = new Date();
      const payout = status === 'PAID' ? await prisma.payout.create({ data: { affiliateId, totalAmount: BigInt(amount), paidAt: now, createdBy: uuidv7() } }) : null;
      return prisma.commission.create({
        data: {
          orderId: uuidv7(), orderCode: `IT-${rand(8).toUpperCase()}`, affiliateId, rateBps: 1000, baseAmount: BigInt(amount * 10), amount: BigInt(amount),
          status: CommissionStatusCodec.toCode(status), confirmedAt: now,
          ...(payout ? { payoutId: payout.id, paidAt: now } : {}), ...(status === 'CANCELLED' ? { cancelledAt: now } : {}),
        },
      });
    };
    const cancelCommission = (id: string) => prisma.commission.update({ where: { id }, data: { status: CommissionStatusCodec.toCode('CANCELLED'), cancelledAt: new Date() } });
    const balance = async (token: string) => (await api('GET', '/me/payout-requests/balance', { token })).body.data;
    const submit = (token: string, body: unknown = {}) => api('POST', '/me/payout-requests', { token, body });

    beforeAll(async () => { await prisma.affiliateSetting.deleteMany({ where: { key: 'min_payout_amount' } }); });
    afterAll(async () => { await prisma.affiliateSetting.deleteMany({ where: { key: 'min_payout_amount' } }); });

    it('mặc định tối thiểu 100.000đ: số dư, lý do chưa rút được, thiếu thông tin nhận tiền', async () => {
      const a = await makeAffiliate(); // chưa có thông tin ngân hàng
      await confirmed(a.id, 150_000);
      await confirmed(a.id, 40_000, 'PAID'); // đã chi: không tính
      await confirmed(a.id, 30_000, 'CANCELLED'); // đã hủy: không tính
      let b = await balance(a.token);
      expect(b).toMatchObject({ confirmedAmount: 150_000, availableAmount: 150_000, minPayoutAmount: 100_000, canRequest: false, blockedReason: 'NO_PAYMENT_INFO', openRequest: null });
      const r = await submit(a.token);
      expect(r.status).toBe(422);
      expect(JSON.stringify(r.body)).toContain('thông tin nhận tiền');
      await prisma.affiliate.update({ where: { id: a.id }, data: { bankName: 'Vietcombank', bankAccountNo: '001', bankAccountHolder: 'A' } });
      b = await balance(a.token);
      expect(b).toMatchObject({ canRequest: true, blockedReason: null });
    });

    it('chưa đạt tối thiểu thì từ chối; đủ rồi thì được (biên đúng bằng mức tối thiểu)', async () => {
      const a = await withBank();
      await confirmed(a.id, 99_999);
      expect(await balance(a.token)).toMatchObject({ canRequest: false, blockedReason: 'BELOW_MINIMUM', availableAmount: 99_999 });
      const low = await submit(a.token);
      expect(low.status).toBe(422);
      expect(JSON.stringify(low.body)).toContain('tối thiểu');
      await confirmed(a.id, 1);
      const ok = await submit(a.token, { note: 'Em xin rút ạ' });
      expect(ok.status).toBe(201);
      expect(ok.body.data).toMatchObject({ amount: 100_000, status: 'PENDING', note: 'Em xin rút ạ', bank: { name: 'Vietcombank', accountNo: '0011223344', accountHolder: 'NGUYEN VAN A' } });
    });

    it('admin đổi mức tối thiểu thì áp dụng ngay; giá trị sai bị từ chối', async () => {
      const a = await withBank();
      await confirmed(a.id, 150_000);
      await setMin(200_000);
      expect(await balance(a.token)).toMatchObject({ minPayoutAmount: 200_000, canRequest: false, blockedReason: 'BELOW_MINIMUM' });
      expect((await submit(a.token)).status).toBe(422);
      await setMin(50_000);
      expect(await balance(a.token)).toMatchObject({ minPayoutAmount: 50_000, canRequest: true });
      const t = adminToken();
      for (const value of [-1, 1.5, 100_000_001, 'abc']) expect((await api('PATCH', '/affiliate-settings/min_payout_amount', { token: t, body: { value } })).status, String(value)).toBe(400);
      expect((await api('GET', '/affiliate-settings', { token: t })).body.data.some((s: any) => s.key === 'min_payout_amount')).toBe(true);
      await setMin(100_000);
    });

    it('khoản trừ chờ làm giảm số dư rút được', async () => {
      const a = await withBank();
      await confirmed(a.id, 130_000);
      const paid = await confirmed(a.id, 30_000, 'PAID');
      await prisma.adjustment.create({ data: { commissionId: paid.id, orderId: paid.orderId, orderCode: paid.orderCode, affiliateId: a.id, amount: 30_000n, reason: 'IT hoàn đơn', status: AdjustmentStatusCodec.toCode('PENDING') } });
      expect(await balance(a.token)).toMatchObject({ confirmedAmount: 130_000, pendingAdjustmentAmount: 30_000, availableAmount: 100_000, canRequest: true });
      const b = await withBank();
      const p2 = await confirmed(b.id, 40_000, 'PAID');
      await confirmed(b.id, 120_000);
      await prisma.adjustment.create({ data: { commissionId: p2.id, orderId: p2.orderId, orderCode: p2.orderCode, affiliateId: b.id, amount: 40_000n, reason: 'IT hoàn đơn', status: AdjustmentStatusCodec.toCode('PENDING') } });
      expect(await balance(b.token)).toMatchObject({ availableAmount: 80_000, canRequest: false, blockedReason: 'BELOW_MINIMUM' });
    });

    it('mỗi CTV một yêu cầu chờ; xem danh sách; hủy; gửi lại sau khi hủy; hai lần bấm cùng lúc chỉ một thành công', async () => {
      const a = await withBank();
      await confirmed(a.id, 200_000);
      const [x, y] = await Promise.all([submit(a.token), submit(a.token)]);
      expect([x.status, y.status].sort()).toEqual([201, 422]);
      const created = [x, y].find((r) => r.status === 201)!.body.data;
      expect(await prisma.payoutRequest.count({ where: { affiliateId: a.id, status: PayoutRequestStatusCodec.toCode('PENDING') } })).toBe(1);
      expect(await balance(a.token)).toMatchObject({ canRequest: false, blockedReason: 'OPEN_REQUEST', openRequest: { id: created.id, status: 'PENDING' } });
      expect((await api('GET', '/me/payout-requests', { token: a.token })).body.data.map((r: any) => r.id)).toEqual([created.id]);

      const other = await withBank();
      expect((await api('POST', `/me/payout-requests/${created.id}/cancel`, { token: other.token })).status).toBe(404); // của người khác
      expect((await api('GET', '/me/payout-requests', { token: other.token })).body.data).toEqual([]);
      const cancelled = await api('POST', `/me/payout-requests/${created.id}/cancel`, { token: a.token });
      expect(cancelled.status).toBe(200);
      expect(cancelled.body.data.status).toBe('CANCELLED');
      expect((await api('POST', `/me/payout-requests/${created.id}/cancel`, { token: a.token })).status).toBe(422); // đã xử lý
      expect((await submit(a.token)).status).toBe(201); // hủy rồi gửi lại được
      expect((await api('POST', '/me/payout-requests/abc/cancel', { token: a.token })).status).toBe(400);
    });

    it('admin duyệt: tạo đợt chi trả gom hoa hồng, đóng yêu cầu, kèm mã giao dịch; duyệt lần hai bị từ chối', async () => {
      const a = await withBank();
      const c1 = await confirmed(a.id, 70_000);
      const c2 = await confirmed(a.id, 80_000);
      const r = (await submit(a.token, { note: 'Rút giúp em' })).body.data;
      const admin = adminToken();

      const list = await api('GET', `/payout-requests?filter[status]=PENDING&filter[affiliateId]=${a.id}`, { token: admin });
      expect(list.body.data).toHaveLength(1);
      expect(list.body.data[0]).toMatchObject({ id: r.id, amount: 150_000, affiliate: { fullName: a.fullName, referralCode: a.referralCode }, bank: { accountNo: '0011223344' } });

      const adminId = uuidv7();
      const ap = await api('POST', `/payout-requests/${r.id}/approve`, { token: tokenFor(adminId, 'ADMIN'), body: { paymentReference: 'IT-CK-001', note: 'Đã chuyển' } });
      expect(ap.status).toBe(200);
      expect(ap.body.data.request).toMatchObject({ id: r.id, status: 'APPROVED', payoutId: ap.body.data.payoutId });
      const payout = await prisma.payout.findUniqueOrThrow({ where: { id: ap.body.data.payoutId } });
      expect(payout).toMatchObject({ affiliateId: a.id, totalAmount: 150_000n, paymentReference: 'IT-CK-001', createdBy: adminId });
      const paid = await prisma.commission.findMany({ where: { id: { in: [c1.id, c2.id] } } });
      expect(paid.every((c) => c.status === CommissionStatusCodec.toCode('PAID') && c.payoutId === payout.id)).toBe(true);
      expect(await balance(a.token)).toMatchObject({ availableAmount: 0, canRequest: false, blockedReason: 'BELOW_MINIMUM', openRequest: null });
      expect((await api('POST', `/payout-requests/${r.id}/approve`, { token: admin, body: {} })).status).toBe(422);
      expect((await api('POST', `/payout-requests/${r.id}/reject`, { token: admin, body: { reason: 'muộn rồi' } })).status).toBe(422);
      expect((await api('POST', `/payout-requests/${uuidv7()}/approve`, { token: admin, body: {} })).status).toBe(404);
    });

    it('duyệt khi số dư đã tụt dưới mức tối thiểu thì từ chối duyệt; admin từ chối phải có lý do, CTV thấy lý do và gửi lại được', async () => {
      const a = await withBank();
      const c1 = await confirmed(a.id, 120_000);
      const r = (await submit(a.token)).body.data;
      await cancelCommission(c1.id); // đơn bị hoàn trong lúc chờ
      const admin = adminToken();
      const ap = await api('POST', `/payout-requests/${r.id}/approve`, { token: admin, body: {} });
      expect(ap.status).toBe(422);
      expect(JSON.stringify(ap.body)).toContain('thấp hơn mức tối thiểu');
      expect((await prisma.payoutRequest.findUniqueOrThrow({ where: { id: r.id } })).status).toBe(PayoutRequestStatusCodec.toCode('PENDING'));

      expect((await api('POST', `/payout-requests/${r.id}/reject`, { token: admin, body: {} })).status).toBe(400);
      expect((await api('POST', `/payout-requests/${r.id}/reject`, { token: admin, body: { reason: 'ab' } })).status).toBe(400);
      const rej = await api('POST', `/payout-requests/${r.id}/reject`, { token: admin, body: { reason: 'Số dư không còn đủ' } });
      expect(rej.status).toBe(200);
      expect(rej.body.data).toMatchObject({ status: 'REJECTED', rejectReason: 'Số dư không còn đủ' });
      expect((await api('GET', '/me/payout-requests', { token: a.token })).body.data[0]).toMatchObject({ status: 'REJECTED', rejectReason: 'Số dư không còn đủ' });
      await confirmed(a.id, 150_000);
      expect((await submit(a.token)).status).toBe(201);
    });

    it('admin chi trả trực tiếp ở trang Chi trả cũng đóng yêu cầu đang chờ của CTV đó', async () => {
      const a = await withBank();
      await confirmed(a.id, 110_000);
      const r = (await submit(a.token)).body.data;
      const pay = await api('POST', '/payouts', { token: adminToken(), body: { affiliateId: a.id } });
      expect(pay.status).toBe(201);
      const after = await prisma.payoutRequest.findUniqueOrThrow({ where: { id: r.id } });
      expect(after).toMatchObject({ status: PayoutRequestStatusCodec.toCode('APPROVED'), payoutId: pay.body.data.id });
      expect(after.handledAt).not.toBeNull();
    });

    it('CTV chưa được duyệt hoặc bị khóa không rút được; phân quyền', async () => {
      const suspended = await withBank({ status: 'SUSPENDED' });
      await confirmed(suspended.id, 500_000);
      expect(await balance(suspended.token)).toMatchObject({ canRequest: false, blockedReason: 'NOT_ACTIVE' });
      expect((await submit(suspended.token)).status).toBe(422);

      expect((await api('GET', '/me/payout-requests/balance')).status).toBe(401);
      expect((await api('POST', '/me/payout-requests', { body: {} })).status).toBe(401);
      expect((await api('GET', '/me/payout-requests/balance', { token: adminToken() })).status).toBe(403);
      const a = await withBank();
      expect((await api('GET', '/payout-requests', { token: a.token })).status).toBe(403);
      expect((await api('POST', `/payout-requests/${uuidv7()}/approve`, { token: a.token, body: {} })).status).toBe(403);
      expect((await api('POST', `/payout-requests/${uuidv7()}/reject`, { token: a.token, body: { reason: 'xxx' } })).status).toBe(403);
      expect((await api('GET', '/me/payout-requests/balance', { token: tokenFor(uuidv7(), 'AFFILIATE') })).status).toBe(404); // chưa có hồ sơ CTV
      expect((await submit(a.token, { note: 'x'.repeat(301) })).status).toBe(400);
    });
  });

  // ═════════════════════════ Hồ sơ: mã tự sinh, CCCD, ảnh CCCD riêng tư ═════════════════════════
  describe('hồ sơ CTV: mã giới thiệu tự sinh, CCCD và ảnh CCCD', () => {
    it('mã giới thiệu luôn tự sinh từ họ tên, hợp lệ và không trùng; người giới thiệu bỏ trống = tự đăng ký', async () => {
      const a = tokenFor(uuidv7(), 'AFFILIATE');
      const b = tokenFor(uuidv7(), 'AFFILIATE');
      await uploadCards(a); await uploadCards(b);
      const ra = await api('POST', '/me/affiliate', { token: a, body: { fullName: 'Nguyễn Thị Linh', phone: `09${digits(8)}`, idNumber: idNo() } });
      const rb = await api('POST', '/me/affiliate', { token: b, body: { fullName: 'Trần Văn Linh', phone: `09${digits(8)}`, idNumber: idNo(), referrerCode: '' } });
      for (const r of [ra, rb]) { expect(r.status).toBe(201); affiliateIds.push(r.body.data.id); }
      expect(ra.body.data.referralCode).toMatch(/^linh\d{4}$/);
      expect(rb.body.data.referralCode).toMatch(/^linh\d{4}$/);
      expect(ra.body.data.referralCode).not.toBe(rb.body.data.referralCode);
      expect(rb.body.data.referrer).toBeNull();
    });

    it('chưa tải đủ ảnh CCCD hai mặt thì không lập được hồ sơ', async () => {
      const t = tokenFor(uuidv7(), 'AFFILIATE');
      const body = { fullName: 'Test Thiếu Ảnh', phone: `09${digits(8)}`, idNumber: idNo() };
      const none = await api('POST', '/me/affiliate', { token: t, body });
      expect(none.status).toBe(400);
      expect(JSON.stringify(none.body)).toContain('mặt trước và mặt sau');
      expect((await putIdCard(t, 'front')).status).toBe(200);
      const half = await api('POST', '/me/affiliate', { token: t, body });
      expect(JSON.stringify(half.body)).toContain('mặt sau');
      expect(half.status).toBe(400);
    });

    it('một số CCCD chỉ đăng ký được một hồ sơ; hồ sơ trả số CCCD, link, tình trạng ảnh', async () => {
      const id = idNo();
      const a = tokenFor(uuidv7(), 'AFFILIATE');
      const b = tokenFor(uuidv7(), 'AFFILIATE');
      await uploadCards(a); await uploadCards(b);
      const ra = await api('POST', '/me/affiliate', { token: a, body: { fullName: 'Test CCCD', phone: `09${digits(8)}`, idNumber: id, socialUrl: 'https://tiktok.com/@test' } });
      expect(ra.status).toBe(201);
      affiliateIds.push(ra.body.data.id);
      expect(ra.body.data).toMatchObject({ idNumber: id, socialUrl: 'https://tiktok.com/@test', idCard: { front: true, back: true } });
      const rb = await api('POST', '/me/affiliate', { token: b, body: { fullName: 'Test CCCD Hai', phone: `09${digits(8)}`, idNumber: id } });
      expect(rb.status).toBe(409);
      expect(rb.body.error.message).toContain('CCCD');
      // CTV sửa link mạng xã hội (chuỗi rỗng = xóa), không sửa được số CCCD
      expect((await api('PATCH', '/me/affiliate', { token: a, body: { socialUrl: '' } })).body.data.socialUrl).toBeNull();
      expect((await api('PATCH', '/me/affiliate', { token: a, body: { idNumber: idNo() } })).status).toBe(400);
    });

    it('ảnh CCCD riêng tư: chỉ chủ hồ sơ và admin xem được, không cache; tệp không phải ảnh bị từ chối', async () => {
      const owner = tokenFor(uuidv7(), 'AFFILIATE');
      await uploadCards(owner);
      const created = await api('POST', '/me/affiliate', { token: owner, body: { fullName: 'Test Ảnh', phone: `09${digits(8)}`, idNumber: idNo() } });
      affiliateIds.push(created.body.data.id);
      const get = (path: string, token?: string) => fetch(`${base}${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });

      const mine = await get('/me/affiliate/id-card/front', owner);
      expect(mine.status).toBe(200);
      expect(mine.headers.get('cache-control')).toContain('no-store');
      expect(Buffer.from(await mine.arrayBuffer()).equals(PNG)).toBe(true);
      const byAdmin = await get(`/affiliates/${created.body.data.id}/id-card/back`, adminToken());
      expect(byAdmin.status).toBe(200);
      expect(byAdmin.headers.get('content-type')).toBe('image/png');

      const stranger = tokenFor(uuidv7(), 'AFFILIATE');
      expect((await get(`/affiliates/${created.body.data.id}/id-card/front`, stranger)).status).toBe(403); // CTV khác không vào được API admin
      expect((await get('/me/affiliate/id-card/front', stranger)).status).toBe(404); // chỉ thấy ảnh của chính mình (chưa có)
      expect((await get('/me/affiliate/id-card/front')).status).toBe(401);
      expect((await get('/me/affiliate/id-card/side', owner)).status).toBe(404);
      expect((await get(`/affiliates/${uuidv7()}/id-card/front`, adminToken())).status).toBe(404);

      expect((await putIdCard(owner, 'front', Buffer.from('khong phai anh'), 'image/png')).status).toBe(400);
      expect((await putIdCard(owner, 'front', PNG, 'application/pdf')).status).toBe(400);
      expect((await putIdCard(owner, 'side')).status).toBe(404);
      // tải lại thay ảnh cũ
      expect((await putIdCard(owner, 'front')).status).toBe(200);
    });
  });

  // ═════════════════════════ Team CTV và hoa hồng theo kỳ ═════════════════════════
  describe('team CTV: vai trò TEAM và hoa hồng theo kỳ', () => {
    /** Ngày đầu tháng (giờ VN) lệch `offset` tháng so với tháng hiện tại, dạng YYYY-MM-DD. */
    const monthStart = (offset: number) => {
      const [y, m] = toVnDateString(new Date()).split('-').map(Number);
      const d = new Date(Date.UTC(y, m - 1 + offset, 1));
      return d.toISOString().slice(0, 10);
    };
    const roleChanged = (userId: string, fromRole: 'AFFILIATE' | 'TEAM' | 'CUSTOMER', toRole: 'AFFILIATE' | 'TEAM' | 'CUSTOMER') =>
      createEnvelope({ type: EventTypes.USER_ROLE_CHANGED, source: 'user', aggregateType: 'User', aggregateId: userId, payload: { userId, fromRole, toRole } });
    const isTeamOf = async (id: string) => (await prisma.affiliate.findUniqueOrThrow({ where: { id } })).isTeam;

    let team: Awaited<ReturnType<typeof makeAffiliate>>;
    let teamToken = '';
    beforeAll(async () => {
      team = await makeAffiliate({ rate: 1000 });
      teamToken = tokenFor(team.userId, 'TEAM');
    });

    it('admin đổi vai trò sang TEAM: hồ sơ được đánh dấu team (qua sự kiện), đổi lại thì bỏ', async () => {
      const toTeam = roleChanged(team.userId, 'AFFILIATE', 'TEAM');
      await publish(toTeam);
      await waitProcessed(toTeam.id);
      expect(await isTeamOf(team.id)).toBe(true);
      // gửi lại cùng sự kiện không đổi gì (inbox)
      await publish(toTeam);

      const back = roleChanged(team.userId, 'TEAM', 'AFFILIATE');
      await publish(back);
      await waitProcessed(back.id);
      expect(await isTeamOf(team.id)).toBe(false);

      const again = roleChanged(team.userId, 'AFFILIATE', 'TEAM');
      await publish(again);
      await waitProcessed(again.id);
      expect(await isTeamOf(team.id)).toBe(true);
    });

    it('tài khoản TEAM dùng được các API của CTV, thấy isTeam; không vào được API admin', async () => {
      const me = await api('GET', '/me/affiliate', { token: teamToken });
      expect(me.status).toBe(200);
      expect(me.body.data).toMatchObject({ id: team.id, isTeam: true });
      expect((await api('GET', '/me/commissions', { token: teamToken })).status).toBe(200);
      expect((await api('GET', '/me/links', { token: teamToken })).status).toBe(200);
      expect((await api('GET', '/me/team-periods', { token: teamToken })).status).toBe(200);
      expect((await api('GET', '/team-periods', { token: teamToken })).status).toBe(403);
      expect((await api('POST', '/team-periods', { token: teamToken, body: {} })).status).toBe(403);
      expect((await api('GET', '/me/team-periods')).status).toBe(401);
      expect((await api('GET', `/affiliates/${team.id}`, { token: adminToken() })).body.data.isTeam).toBe(true);
    });

    it('team tự lập hồ sơ (chưa có hồ sơ khi được đổi vai trò): hồ sơ được đánh dấu team ngay', async () => {
      const userId = uuidv7();
      const token = tokenFor(userId, 'TEAM');
      await uploadCards(token);
      const r = await api('POST', '/me/affiliate', { token, body: { fullName: 'Team Tự Lập', phone: `09${digits(8)}`, idNumber: idNo() } });
      expect(r.status).toBe(201);
      affiliateIds.push(r.body.data.id);
      expect(r.body.data).toMatchObject({ status: 'PENDING', isTeam: true });
    });

    it('đơn qua team không sinh hoa hồng theo đơn; ghi nhận CTV cho đơn không kèm tỷ lệ', async () => {
      const placed = placedEvent({ affiliateId: team.id, rate: 1000, subtotal: 500_000 });
      await publish(placed);
      await waitProcessed(placed.id);
      expect(await commissionOf(placed.payload.orderId)).toBeNull();

      const resolved = await api('POST', '/internal/attribution/resolve', { headers: { 'x-internal-key': INTERNAL_KEY }, body: { referralCode: team.referralCode, customerPhone: `09${digits(8)}` } });
      expect(resolved.status).toBe(200);
      expect(resolved.body.data).toMatchObject({ affiliateId: team.id, attributionSource: 'CODE', commissionRateBps: null });
    });

    it('đặt kỳ: chỉ cho team, phải đúng ngày đầu kỳ, không trùng kỳ', async () => {
      const admin = adminToken();
      const normal = await makeAffiliate();
      expect((await api('POST', '/team-periods', { token: admin, body: { affiliateId: normal.id, periodType: 'MONTH', periodStart: monthStart(0), rateBps: 500 } })).status).toBe(422);
      expect((await api('POST', '/team-periods', { token: admin, body: { affiliateId: uuidv7(), periodType: 'MONTH', periodStart: monthStart(0), rateBps: 500 } })).status).toBe(404);
      const midMonth = `${monthStart(0).slice(0, 8)}15`;
      expect((await api('POST', '/team-periods', { token: admin, body: { affiliateId: team.id, periodType: 'MONTH', periodStart: midMonth, rateBps: 500 } })).status).toBe(400);
      expect((await api('POST', '/team-periods', { token: admin, body: { affiliateId: team.id, periodType: 'QUARTER', periodStart: '2026-02-01', rateBps: 500 } })).status).toBe(400);
      expect((await api('POST', '/team-periods', { token: admin, body: { affiliateId: team.id, periodType: 'MONTH', periodStart: monthStart(0), rateBps: 10_001 } })).status).toBe(400);
      expect((await api('POST', '/team-periods', { token: admin, body: { affiliateId: team.id, periodType: 'WEEK', periodStart: monthStart(0), rateBps: 500 } })).status).toBe(400);

      fakeRevenue.set(team.id, { orders: 3, revenue: 1_234_567 });
      const r = await api('POST', '/team-periods', { token: admin, body: { affiliateId: team.id, periodType: 'MONTH', periodStart: monthStart(0), rateBps: 500, note: 'Kỳ thử' } });
      expect(r.status).toBe(201);
      expect(r.body.data).toMatchObject({
        affiliateId: team.id, periodType: 'MONTH', periodStart: monthStart(0), rateBps: 500, status: 'OPEN', state: 'RUNNING', canFinalize: false,
        orderCount: 3, revenue: 1_234_567, estimatedAmount: 61_728, amount: null, note: 'Kỳ thử', revenueUnavailable: false,
      });
      // Quý chứa tháng này trùng thời gian; cùng tháng thì trùng ngày bắt đầu.
      const q = Number(monthStart(0).slice(5, 7));
      const quarterStart = `${monthStart(0).slice(0, 5)}${String(Math.floor((q - 1) / 3) * 3 + 1).padStart(2, '0')}-01`;
      expect((await api('POST', '/team-periods', { token: admin, body: { affiliateId: team.id, periodType: 'QUARTER', periodStart: quarterStart, rateBps: 500 } })).status).toBe(409);
      expect((await api('POST', '/team-periods', { token: admin, body: { affiliateId: team.id, periodType: 'MONTH', periodStart: monthStart(0), rateBps: 700 } })).status).toBe(409);
    });

    it('kỳ đang chạy: chưa chốt được; sửa được tỷ lệ; team không thấy số tiền dự kiến', async () => {
      const admin = adminToken();
      const current = (await api('GET', `/team-periods?affiliateId=${team.id}`, { token: admin })).body.data.find((p: any) => p.periodStart === monthStart(0));
      expect((await api('POST', `/team-periods/${current.id}/finalize`, { token: admin })).status).toBe(422);
      const edited = await api('PATCH', `/team-periods/${current.id}`, { token: admin, body: { rateBps: 800 } });
      expect(edited.status).toBe(200);
      expect(edited.body.data).toMatchObject({ rateBps: 800, estimatedAmount: 98_765 });

      const mine = await api('GET', '/me/team-periods', { token: teamToken });
      expect(mine.status).toBe(200);
      const row = mine.body.data.find((p: any) => p.id === current.id);
      expect(row).toMatchObject({ status: 'OPEN', orderCount: 3, revenue: 1_234_567, amount: null });
      expect(row).not.toHaveProperty('estimatedAmount');
      // CTV khác không thấy kỳ của team
      expect((await api('GET', '/me/team-periods', { token: (await makeAffiliate()).token })).body.data).toEqual([]);
    });

    it('kỳ đã hết: chốt ghi doanh thu và số tiền; sau đó không sửa/xóa; chi một lần', async () => {
      const admin = adminToken();
      fakeRevenue.set(team.id, { orders: 7, revenue: 10_000_001 });
      const created = await api('POST', '/team-periods', { token: admin, body: { affiliateId: team.id, periodType: 'MONTH', periodStart: monthStart(-1), rateBps: 550 } });
      expect(created.status).toBe(201);
      const id = created.body.data.id;
      expect(created.body.data).toMatchObject({ state: 'ENDED', canFinalize: true });

      const done = await api('POST', `/team-periods/${id}/finalize`, { token: admin });
      expect(done.status).toBe(200);
      expect(done.body.data).toMatchObject({ status: 'FINALIZED', orderCount: 7, revenue: 10_000_001, amount: 550_000, canFinalize: false });
      expect(done.body.data.finalizedAt).toBeTruthy();

      // Doanh thu đổi sau khi chốt không làm đổi số đã chốt.
      fakeRevenue.set(team.id, { orders: 1, revenue: 1 });
      const mine = (await api('GET', '/me/team-periods', { token: teamToken })).body.data.find((p: any) => p.id === id);
      expect(mine).toMatchObject({ status: 'FINALIZED', orderCount: 7, revenue: 10_000_001, amount: 550_000 });

      expect((await api('POST', `/team-periods/${id}/finalize`, { token: admin })).status).toBe(422);
      expect((await api('PATCH', `/team-periods/${id}`, { token: admin, body: { rateBps: 900 } })).status).toBe(422);
      expect((await api('DELETE', `/team-periods/${id}`, { token: admin })).status).toBe(422);

      const paid = await api('POST', `/team-periods/${id}/pay`, { token: admin, body: { paymentReference: 'CK-IT-001' } });
      expect(paid.status).toBe(200);
      expect(paid.body.data).toMatchObject({ status: 'PAID', paymentReference: 'CK-IT-001', amount: 550_000 });
      expect((await api('POST', `/team-periods/${id}/pay`, { token: admin, body: {} })).status).toBe(422);
      expect((await api('GET', '/team-periods?status=PAID', { token: admin })).body.data.some((p: any) => p.id === id)).toBe(true);
    });

    it('chưa chốt thì không chi được; kỳ chưa chốt xóa được', async () => {
      const admin = adminToken();
      const created = await api('POST', '/team-periods', { token: admin, body: { affiliateId: team.id, periodType: 'MONTH', periodStart: monthStart(2), rateBps: 500 } });
      expect(created.status).toBe(201);
      expect(created.body.data.state).toBe('UPCOMING');
      expect((await api('POST', `/team-periods/${created.body.data.id}/pay`, { token: admin, body: {} })).status).toBe(422);
      expect((await api('DELETE', `/team-periods/${created.body.data.id}`, { token: admin })).status).toBe(200);
      expect((await api('DELETE', `/team-periods/${created.body.data.id}`, { token: admin })).status).toBe(404);
    });

    it('ordering lỗi: danh sách vẫn hiện (báo thiếu doanh thu), chốt kỳ báo 503 và không đổi trạng thái', async () => {
      const admin = adminToken();
      const created = await api('POST', '/team-periods', { token: admin, body: { affiliateId: team.id, periodType: 'MONTH', periodStart: monthStart(-2), rateBps: 500 } });
      expect(created.status).toBe(201);
      orderingDown = true;
      try {
        const list = await api('GET', `/team-periods?affiliateId=${team.id}`, { token: admin });
        expect(list.status).toBe(200);
        const row = list.body.data.find((p: any) => p.id === created.body.data.id);
        expect(row).toMatchObject({ status: 'OPEN', revenueUnavailable: true, revenue: null, orderCount: null });
        expect(row).not.toHaveProperty('estimatedAmount');
        expect((await api('POST', `/team-periods/${created.body.data.id}/finalize`, { token: admin })).status).toBe(503);
        expect((await prisma.teamPeriod.findUniqueOrThrow({ where: { id: created.body.data.id } })).status).toBe(1);
      } finally {
        orderingDown = false;
      }
      expect(orderingCalls).toBeGreaterThan(0);
    });
  });
});
