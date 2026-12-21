import { INestApplication, Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import type { AppConfig as GatewayConfig } from '../../gateway/src/config/app-config';
import { EXPOSED_HEADERS } from '../../gateway/src/gateway';
import { clientIp } from '../../gateway/src/proxy/client-ip';
import { sendError } from '../../gateway/src/proxy/proxy';
import { isSafePath } from '../../gateway/src/proxy/routes';
import { buildRules, RateLimiter } from '../../gateway/src/rate-limit/rate-limiter';

const logger = new Logger('Gateway');

/**
 * Middleware của gateway gắn thẳng vào app monolith (không còn proxy HTTP sang tiến trình khác):
 * - Tắt x-powered-by, bật CORS.
 * - Chuẩn hóa đường dẫn trên Passenger (/robots.txt, /sitemap.xml -> SEO; thiếu tiền tố /api -> thêm lại).
 * - Kiểm tra đường dẫn an toàn, giới hạn tốc độ theo IP và ghi log mỗi request (không ghi query string).
 */
export function configureMonolithGateway(app: INestApplication, config: GatewayConfig): void {
  (app.getHttpAdapter().getInstance() as { disable(name: string): void }).disable('x-powered-by');
  app.enableCors({ origin: config.corsOrigins, exposedHeaders: EXPOSED_HEADERS, maxAge: 600 });

  const limiter = config.rateLimit.enabled ? new RateLimiter(buildRules(config.rateLimit)) : null;

  app.use((req: Request, res: Response, next: NextFunction) => {
    // Passenger gắn app ở đường dẫn con (/api) có thể bỏ tiền tố /api; /robots.txt và /sitemap.xml từ .htaccess cũng đi qua đây.
    const seo = /^\/(robots\.txt|sitemap\.xml)(\?|$)/.exec(req.url);
    if (seo) req.url = `/api/public/seo/${seo[1]}`;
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
