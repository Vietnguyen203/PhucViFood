import './load-env';
import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Logger } from '@nestjs/common';
import net from 'node:net';
import { NestFactory } from '@nestjs/core';
import { setupApp } from '@phucvi/shared-library/api';
import { InProcessBus, isInProcessUrl } from '@phucvi/shared-library/messaging';
import { AppModule as AffiliateModule } from '../../affiliate/src/app.module';
import { loadConfig as affiliateConfig } from '../../affiliate/src/config/app-config';
import { AppModule as CatalogModule } from '../../catalog/src/app.module';
import { loadConfig as catalogConfig } from '../../catalog/src/config/app-config';
import { AppModule as CustomerModule } from '../../customer/src/app.module';
import { loadConfig as customerConfig } from '../../customer/src/config/app-config';
import { AppModule as GatewayModule } from '../../gateway/src/app.module';
import { loadConfig as gatewayConfig } from '../../gateway/src/config/app-config';
import { configureGateway } from '../../gateway/src/gateway';
import { AppModule as OrderingModule } from '../../ordering/src/app.module';
import { loadConfig as orderingConfig } from '../../ordering/src/config/app-config';
import { AppModule as TrackingModule } from '../../tracking/src/app.module';
import { loadConfig as trackingConfig } from '../../tracking/src/config/app-config';
import { AppModule as UserModule } from '../../user/src/app.module';
import { loadConfig as userConfig } from '../../user/src/config/app-config';
import { internalEnv, SERVICE_ORDER, servicePorts, type Ports, type ServiceName } from './layout';

/**
 * Bản chạy gộp cho hosting cPanel (Node.js App/Passenger, không Docker, không RabbitMQ):
 * - 6 service nghiệp vụ chạy như cũ nhưng trong cùng tiến trình, mỗi service nghe một cổng nội bộ 127.0.0.1 (xem layout.ts);
 *   gọi nhau qua HTTP nội bộ y như trong Docker (không đổi mã nghiệp vụ).
 * - Gateway nghe cổng của Passenger (hoặc STANDALONE_PORT khi chạy tay), chuyển /api/* tới service như cũ.
 * - RABBITMQ_URL=memory:// thì sự kiện đi qua bus trong tiến trình (outbox/inbox giữ nguyên đảm bảo, xem in-process.ts).
 */

type Env = Record<string, string | undefined>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ModuleFactory = { forRoot(config: any): any };

const BOOT: Record<ServiceName, { module: ModuleFactory; load: (env: Env) => unknown }> = {
  user: { module: UserModule, load: userConfig },
  affiliate: { module: AffiliateModule, load: affiliateConfig },
  catalog: { module: CatalogModule, load: catalogConfig },
  ordering: { module: OrderingModule, load: orderingConfig },
  customer: { module: CustomerModule, load: customerConfig },
  tracking: { module: TrackingModule, load: trackingConfig },
};

declare const PhusionPassenger: { configure(options: { autoInstall: boolean }): void } | undefined;

const logger = new Logger('Standalone');

/**
 * Service nội bộ chỉ nghe 127.0.0.1, bên ngoài vào qua gateway. Gọi thẳng net.Server.prototype.listen: trình chạy Node
 * của hosting (Passenger, LiteSpeed lsnode) vá http.Server.prototype.listen để lấy lần listen ĐẦU TIÊN về cổng của nó;
 * nếu service nội bộ listen trước thì hosting chuyển request ngoài vào nhầm service đó thay vì gateway.
 */
function listenInternal(server: net.Server, port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    (net.Server.prototype.listen as (this: net.Server, port: number, host: string, cb: () => void) => net.Server).call(server, port, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });
}

async function bootService(name: ServiceName, env: Env, ports: Ports): Promise<INestApplication> {
  const { module, load } = BOOT[name];
  const port = ports[name];
  const config = load({ ...env, PORT: String(port) }); // dừng ngay nếu cấu hình sai
  const app = await NestFactory.create(module.forRoot(config), { logger: ['error', 'warn', 'log'] });
  setupApp(app, { globalPrefix: 'api' });
  await app.init();
  await listenInternal(app.getHttpServer() as net.Server, port);
  logger.log(`${name} sẵn sàng (127.0.0.1:${port})`);
  return app;
}

async function bootstrap(): Promise<void> {
  // Passenger: tắt việc tự chiếm lần listen() đầu tiên, gateway nghe 'passenger' một cách tường minh.
  const passenger = typeof PhusionPassenger !== 'undefined';
  if (passenger) PhusionPassenger!.configure({ autoInstall: false });

  const ports = await servicePorts(process.env);
  const env: Env = { ...process.env, ...internalEnv(ports) };
  const inProcess = isInProcessUrl(env.RABBITMQ_URL ?? '');

  const apps: INestApplication[] = [];
  for (const name of SERVICE_ORDER) apps.push(await bootService(name, env, ports));
  // Mọi consumer đã đăng ký: giờ mới cho sự kiện đi (trước đó relay giữ sự kiện lại outbox).
  if (inProcess) InProcessBus.shared().open();

  const config = gatewayConfig(env);
  const gateway = await NestFactory.create(GatewayModule.forRoot(config), { bodyParser: false });
  setupApp(gateway, { globalPrefix: 'api' });
  // Passenger gắn app ở một đường dẫn con (vd /api) có thể bỏ tiền tố đó khỏi URL: thêm lại để định tuyến như cũ.
  // /robots.txt và /sitemap.xml: .htaccess chuyển vào Node nhưng Passenger vẫn giữ đường dẫn gốc, nên đổi sang route SEO của catalog.
  gateway.use((req: { url: string }, _res: unknown, next: () => void) => {
    const seo = /^\/(robots\.txt|sitemap\.xml)(\?|$)/.exec(req.url);
    if (seo) req.url = `/api/public/seo/${seo[1]}`;
    else if (req.url !== '/api' && !req.url.startsWith('/api/') && !req.url.startsWith('/api?')) req.url = `/api${req.url === '/' ? '' : req.url}`;
    next();
  });
  configureGateway(gateway, config);
  // Chạy tay: STANDALONE_PORT (không dùng PORT của .env máy dev, đó là cổng service user). Trên hosting LiteSpeed (lsnode),
  // lần listen này được hosting chuyển về socket của nó, cổng truyền vào không quan trọng.
  const port = Number(env.STANDALONE_PORT ?? config.port);
  await (passenger ? gateway.listen('passenger') : gateway.listen(port));
  apps.push(gateway);
  logger.log(`Gateway sẵn sàng${passenger ? ' (Passenger)' : ` tại http://localhost:${port}/api`}; bus sự kiện: ${inProcess ? 'trong tiến trình' : 'RabbitMQ'}`);
}

bootstrap().catch((err) => {
  console.error(err instanceof Error ? err.stack ?? err.message : err);
  process.exit(1);
});
