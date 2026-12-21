import './load-env';
import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { setupApp } from '@phucvi/shared-library/api';
import { InProcessBus, isInProcessUrl } from '@phucvi/shared-library/messaging';
import { loadConfig as gatewayConfig } from '../../gateway/src/config/app-config';
import { configureMonolithGateway } from './gateway-middleware';
import { MonolithAppModule } from './monolith.module';

/**
 * App monolith duy nhất cho cả Docker lẫn hosting cPanel (Node.js App / Passenger / LiteSpeed lsnode):
 * - Một NestJS app chứa đủ 6 miền nghiệp vụ, một PrismaService (một DATABASE_URL, một connection pool).
 * - Gọi giữa các miền đi trực tiếp qua ports trong tiến trình (không còn HTTP nội bộ /internal/*).
 * - Middleware của gateway (CORS, giới hạn tốc độ, chuẩn hóa đường dẫn Passenger, log) gắn thẳng vào app.
 * - RABBITMQ_URL=memory:// (mặc định) thì sự kiện outbox/inbox đi qua bus trong tiến trình.
 */

declare const PhusionPassenger: { configure(options: { autoInstall: boolean }): void } | undefined;

const logger = new Logger('Monolith');

async function bootstrap(): Promise<void> {
  const passenger = typeof PhusionPassenger !== 'undefined';
  if (passenger) PhusionPassenger!.configure({ autoInstall: false });

  const env = process.env;
  const rabbitUrl = env.RABBITMQ_URL ?? 'memory://';
  const inProcess = isInProcessUrl(rabbitUrl);
  const gwConfig = gatewayConfig(env);

  const app = await NestFactory.create(MonolithAppModule.forRoot(env), { logger: ['error', 'warn', 'log'] });
  setupApp(app, { globalPrefix: 'api' });
  configureMonolithGateway(app, gwConfig);
  await app.init();

  // Mọi consumer đã đăng ký: giờ mới mở bus trong tiến trình cho outbox relay phát sự kiện.
  if (inProcess) InProcessBus.shared().open();

  const port = Number(env.STANDALONE_PORT ?? env.GATEWAY_PORT ?? gwConfig.port);
  await (passenger ? app.listen('passenger') : app.listen(port));
  logger.log(`Monolith sẵn sàng${passenger ? ' (Passenger)' : ` tại http://localhost:${port}/api`}; bus sự kiện: ${inProcess ? 'trong tiến trình' : 'RabbitMQ'}`);
}

bootstrap().catch((err) => {
  console.error(err instanceof Error ? err.stack ?? err.message : err);
  process.exit(1);
});
