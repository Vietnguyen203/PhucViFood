import { INestApplication, Logger } from '@nestjs/common';
import type { ServerResponse } from 'node:http';
import type { NextFunction, Request, Response } from 'express';
import type { AppConfig as GatewayConfig } from '../../gateway/src/config/app-config';
import { clientIp } from '../../gateway/src/proxy/client-ip';
import { isSafePath } from '../../gateway/src/proxy/routes';
import { buildRules, RateLimiter } from '../../gateway/src/rate-limit/rate-limiter';
import { SEARCH_BOT_UA } from '../../catalog/src/seo/share';

const logger = new Logger('Gateway');

/** Header client cần đọc được (tải file, giới hạn tốc độ, mã yêu cầu). */
export const EXPOSED_HEADERS = ['Content-Disposition', 'X-Row-Count', 'X-Stats-Available', 'X-Request-Id', 'Retry-After', 'X-RateLimit-Limit', 'X-RateLimit-Remaining'];

function sendError(res: ServerResponse, status: number, code: string, message: string, requestId?: string, headers: Record<string, string | number> = {}): void {
  if (res.headersSent) { res.destroy(); return; }
  const body = JSON.stringify({ success: false, error: { code, message }, ...(requestId ? { requestId } : {}) });
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(body), ...headers });
  res.end(body);
}

/**
 * Middleware của gateway gắn thẳng vào app monolith (không còn proxy HTTP sang tiến trình khác):
 * - Tắt x-powered-by, bật CORS.
 * - Chuẩn hóa đường dẫn trên Passenger (/robots.txt, /sitemap.xml, trang xem trước cho bot chia sẻ -> SEO; thiếu tiền tố /api -> thêm lại).
 * - Kiểm tra đường dẫn an toàn, giới hạn tốc độ theo IP và ghi log mỗi request (không ghi query string).
 */
export function configureMonolithGateway(app: INestApplication, config: GatewayConfig): void {
  const express = app.getHttpAdapter().getInstance() as { disable(name: string): void; set(name: string, value: unknown): void };
  express.disable('x-powered-by');
  // req.ip là IP khách thật sau proxy (LiteSpeed, Caddy), cùng cách tính với clientIp: khóa đăng nhập theo IP và ghi IP phiên đăng nhập dựa vào đây.
  express.set('trust proxy', config.trustProxyHops > 0 ? config.trustProxyHops : false);
  app.enableCors({ origin: config.corsOrigins, exposedHeaders: EXPOSED_HEADERS, maxAge: 600 });

  const limiter = config.rateLimit.enabled ? new RateLimiter(buildRules(config.rateLimit)) : null;

  app.use((req: Request, res: Response, next: NextFunction) => {
    // Passenger gắn app ở đường dẫn con (/api) có thể bỏ tiền tố /api; /robots.txt và /sitemap.xml từ .htaccess cũng đi qua đây.
    const seo = /^\/(robots\.txt|sitemap\.xml)(\?|$)/.exec(req.url);
    // Bot chia sẻ link và bot tìm kiếm được .htaccess chuyển vào app với đường dẫn trang gốc (người thật không tới app bằng
    // đường dẫn này): bot tìm kiếm nhận trang đầy đủ (/seo/page), bot chia sẻ nhận trang xem trước (/seo/share).
    const share = /^(\/(?:products|news|landing|r)\/[^/?]+\/?)(?:\?(.*))?$/.exec(req.url);
    const page = SEARCH_BOT_UA.test(req.headers['user-agent'] ?? '')
      ? /^(\/(?:products|news|affiliate|(?:products|news|landing|categories|info)\/[^/?]+)\/?)(?:\?.*)?$/.exec(req.url) : null;
    if (seo) req.url = `/api/public/seo/${seo[1]}`;
    else if (page) req.url = `/api/public/seo/page?path=${encodeURIComponent(page[1])}`;
    else if (share) req.url = `/api/public/seo/share?path=${encodeURIComponent(share[1])}${share[2] ? `&${share[2]}` : ''}`;
    else if (req.url !== '/api' && !req.url.startsWith('/api/') && !req.url.startsWith('/api?')) {
      req.url = `/api${req.url === '/' ? '' : req.url}`;
    }

    const url = req.url ?? '/';
    const q = url.indexOf('?');
    const path = q < 0 ? url : url.slice(0, q);
    if (path !== '/api' && !path.startsWith('/api/')) return next();
    const sub = path.slice(4) || '/';
    if (sub === '/health' || sub.startsWith('/health/')) return next();

    const requestId = (req as unknown as { id?: string }).id ?? '-';
    const ip = clientIp(req, config.trustProxyHops);

    if (!isSafePath(sub)) return sendError(res, 400, 'VALIDATION_FAILED', 'Đường dẫn không hợp lệ', requestId);

    if (limiter) {
      const r = limiter.check(ip, req.method, sub);
      if (Number.isFinite(r.limit)) {
        res.setHeader('X-RateLimit-Limit', r.limit);
        res.setHeader('X-RateLimit-Remaining', r.remaining);
      }
      if (!r.allowed) {
        logger.warn(`[${requestId}] ${ip} bị giới hạn tốc độ: ${req.method} ${sub}`);
        return sendError(res, 429, 'TOO_MANY_REQUESTS', 'Thao tác quá nhanh, vui lòng thử lại sau', requestId, { 'retry-after': r.retryAfterSec });
      }
    }

    const startedAt = Date.now();
    res.on('finish', () => {
      const line = `[${requestId}] ${req.method} ${sub} ${res.statusCode} ${Date.now() - startedAt}ms`;
      if (res.statusCode >= 500) logger.warn(line); else logger.log(line);
    });
    next();
  });
}
