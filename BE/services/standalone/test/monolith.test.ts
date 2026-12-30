import 'reflect-metadata';
import crypto from 'node:crypto';
import http from 'node:http';
import { NestFactory } from '@nestjs/core';
import { INestApplication } from '@nestjs/common';
import { PrismaService } from '@phucvi/database';
import { setupApp } from '@phucvi/shared-library/api';
import { InboxService, OutboxService } from '@phucvi/shared-library/messaging';
import { AFFILIATE_PORT, CUSTOMER_PORT, ORDERS_PORT, STOCK_PORT } from '@phucvi/shared-library/ports';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig as gatewayConfig } from '../../gateway/src/config/app-config';
import { configureMonolithGateway } from '../src/gateway-middleware';
import { PrismaService as UserPrisma } from '../../user/src/prisma/prisma.service';
import { PrismaService as AffiliatePrisma } from '../../affiliate/src/prisma/prisma.service';
import { PrismaService as CatalogPrisma } from '../../catalog/src/prisma/prisma.service';
import { PrismaService as OrderingPrisma } from '../../ordering/src/prisma/prisma.service';
import { PrismaService as CustomerPrisma } from '../../customer/src/prisma/prisma.service';
import { PrismaService as TrackingPrisma } from '../../tracking/src/prisma/prisma.service';
import { MonolithAppModule } from '../src/monolith.module';

/** Sinh cặp khóa RSA tạm cho test (không cần .env). */
function genKeys() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  return {
    privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    publicKey: publicKey.export({ type: 'spki', format: 'pem' }).toString(),
  };
}

/** Đọc tất cả route đã đăng ký trên Express router của Nest app. */
function collectRoutes(app: INestApplication): Array<{ method: string; path: string }> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const express = app.getHttpAdapter().getInstance() as any;
  const router = express.router ?? express._router;
  const stack: Array<{ route?: { path: string | string[]; methods: Record<string, boolean> } }> = router?.stack ?? [];
  const routes: Array<{ method: string; path: string }> = [];
  for (const layer of stack) {
    if (!layer.route) continue;
    const paths = Array.isArray(layer.route.path) ? layer.route.path : [layer.route.path];
    for (const p of paths) {
      for (const [m, on] of Object.entries(layer.route.methods)) {
        if (on) routes.push({ method: m.toUpperCase(), path: p });
      }
    }
  }
  return routes;
}

/** Gửi HTTP request tới server nội bộ đang mở trong test. */
function req(port: number, method: string, path: string, headers: Record<string, string> = {}): Promise<{ status: number; body: string; headers: http.IncomingHttpHeaders }> {
  return new Promise((resolve, reject) => {
    const r = http.request({ hostname: '127.0.0.1', port, method, path, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8'), headers: res.headers }));
    });
    r.on('error', reject);
    r.end();
  });
}

describe('MonolithAppModule: dây nối xuyên module & không trùng route', () => {
  let app: INestApplication;
  let port: number;

  beforeAll(async () => {
    const keys = genKeys();
    const env: Record<string, string> = {
      DATABASE_URL: 'mysql://test:test@127.0.0.1:1/test_db',
      JWT_PRIVATE_KEY: keys.privateKey,
      RABBITMQ_URL: 'memory://',
      OUTBOX_RELAY_ENABLED: 'false',
      OUTBOX_PURGE_ENABLED: 'false',
      MAIL_TRANSPORT: 'log',
      RATE_LIMIT_ENABLED: 'true',
      CORS_ORIGINS: 'http://localhost:5173',
      TRUST_PROXY_HOPS: '1',
    };
    app = await NestFactory.create(MonolithAppModule.forRoot(env, { relayEnabled: false }), { logger: false });
    // Không kết nối DB thật trong test cấu trúc; vẫn test đủ DI, routes, middleware, health.
    const prisma = app.get(PrismaService);
    prisma.onModuleInit = async () => {};
    prisma.onModuleDestroy = async () => {};

    setupApp(app, { globalPrefix: 'api' });
    configureMonolithGateway(app, gatewayConfig(env));
    await app.init();
    await app.listen(0, '127.0.0.1');
    const addr = app.getHttpServer().address();
    port = typeof addr === 'object' && addr ? addr.port : 0;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('req.ip lấy IP khách sau proxy theo TRUST_PROXY_HOPS (khóa đăng nhập theo IP dựa vào đây)', () => {
    expect((app.getHttpAdapter().getInstance() as { get(name: string): unknown }).get('trust proxy')).toBe(1);
  });

  it('không có route nào bị trùng (METHOD + path) giữa 6 miền và health', () => {
    const routes = collectRoutes(app);
    expect(routes.length).toBeGreaterThan(80);
    const seen = new Set<string>();
    const duplicates: string[] = [];
    for (const r of routes) {
      // Chuẩn hóa tên tham số (:id vs :slug ở cùng vị trí là trùng đường dẫn trong Express).
      const normalized = `${r.method} ${r.path.replace(/:[^/]+/g, ':param')}`;
      if (seen.has(normalized)) duplicates.push(`${r.method} ${r.path}`);
      seen.add(normalized);
    }
    expect(duplicates).toEqual([]);
  });

  it('không còn route /api/internal/* nào được mở ra HTTP', () => {
    const routes = collectRoutes(app);
    const internals = routes.filter((r) => r.path.includes('/internal/'));
    expect(internals).toEqual([]);
  });

  it('đăng ký đủ 4 port xuyên module và dùng chung đúng một PrismaService', () => {
    expect(typeof app.get(STOCK_PORT).reserve).toBe('function');
    expect(typeof app.get(AFFILIATE_PORT).resolveAttribution).toBe('function');
    expect(typeof app.get(CUSTOMER_PORT).upsert).toBe('function');
    expect(typeof app.get(ORDERS_PORT).existence).toBe('function');
    const prisma = app.get(PrismaService);
    expect(typeof prisma.$transaction).toBe('function');
    for (const token of [UserPrisma, AffiliatePrisma, CatalogPrisma, OrderingPrisma, CustomerPrisma, TrackingPrisma]) {
      expect(app.get(token)).toBe(prisma);
    }
    expect(app.get(OutboxService) instanceof OutboxService).toBe(true);
    expect(app.get(InboxService) instanceof InboxService).toBe(true);
  });

  it('GET /api/health trả 200 (service: monolith), không lộ x-powered-by, chặn path độc hại', async () => {
    const ok = await req(port, 'GET', '/api/health');
    expect(ok.status).toBe(200);
    expect(ok.headers['x-powered-by']).toBeUndefined();
    expect(JSON.parse(ok.body).data).toMatchObject({ status: 'ok', service: 'monolith' });

    const bad = await req(port, 'GET', '/api/public/%2e%2e/secret');
    expect(bad.status).toBe(400);
  });

  it('bot chia sẻ link (.htaccess chuyển nguyên đường dẫn trang): trả trang có thẻ xem trước, giữ nguyên link CTV', async () => {
    const r = await req(port, 'GET', '/r/abc123?c=fb&fbclid=x');
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toContain('text/html');
    expect(r.body).toContain('<meta property="og:url" content="http://localhost:8443/r/abc123?c=fb">');
    expect(r.body).toContain('location.replace("/r/abc123?c=fb&pv=1")');
  });

  it('bot tìm kiếm (.htaccess chuyển nguyên đường dẫn trang) vào trang đầy đủ /seo/page; không lấy được index.html thì về trang thường', async () => {
    const r = await req(port, 'GET', '/products/khong-co', { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1)' });
    expect(r.status).toBe(302);
    expect(r.headers.location).toBe('/products/khong-co?pv=1');
    const list = await req(port, 'GET', '/info/about', { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1)' });
    expect(list.headers.location).toBe('/info/about?pv=1');
  });
});
