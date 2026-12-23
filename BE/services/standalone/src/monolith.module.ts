import { Controller, DynamicModule, Get, Inject, Module, Res } from '@nestjs/common';
import type { Response } from 'express';
import { DatabaseModule, PrismaService } from '@phucvi/database';
import { ParamTypes } from '@phucvi/shared-library/api';
import { AuthGuardsModule, Public } from '@phucvi/shared-library/auth';
import { MessagingModule } from '@phucvi/shared-library/messaging';
import { AffiliateDomainModule } from '../../affiliate/src/app.module';
import { loadConfig as affiliateConfig } from '../../affiliate/src/config/app-config';
import { CatalogDomainModule } from '../../catalog/src/app.module';
import { loadConfig as catalogConfig } from '../../catalog/src/config/app-config';
import { CustomerDomainModule } from '../../customer/src/app.module';
import { loadConfig as customerConfig } from '../../customer/src/config/app-config';
import { OrderingDomainModule } from '../../ordering/src/app.module';
import { loadConfig as orderingConfig } from '../../ordering/src/config/app-config';
import { TrackingDomainModule } from '../../tracking/src/app.module';
import { loadConfig as trackingConfig } from '../../tracking/src/config/app-config';
import { UserDomainModule } from '../../user/src/app.module';
import { loadConfig as userConfig } from '../../user/src/config/app-config';

type Env = Record<string, string | undefined>;

const DOMAINS = ['user', 'affiliate', 'catalog', 'ordering', 'customer', 'tracking'] as const;

const OUTBOX_TABLES: Record<string, string> = {
  user: 'user_outbox_events',
  affiliate: 'affiliate_outbox_events',
  commission: 'commission_outbox_events',
  catalog: 'catalog_outbox_events',
  ordering: 'ordering_outbox_events',
  customer: 'customer_outbox_events',
};

/** Sự kiện gửi lỗi chừng này lần (backoff đã lên vài chục giây) coi là kẹt: trả hàng về kho, hủy hoa hồng... của đơn đó đang đứng. */
export const STUCK_ATTEMPTS = 5;
const STUCK_SQL = `SELECT ${Object.values(OUTBOX_TABLES).map((t) => `(SELECT COUNT(*) FROM ${t} WHERE published_at IS NULL AND attempts >= ${STUCK_ATTEMPTS})`).join(' + ')} AS n`;

/** Một endpoint health duy nhất cho cả app monolith (giữ thêm /health/services tương thích cron cũ). */
@Public()
@Controller('health')
export class MonolithHealthController {
  private readonly startedAt = Date.now();

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Get()
  check() {
    return { status: 'ok', service: 'monolith', uptimeSeconds: Math.round((Date.now() - this.startedAt) / 1000) };
  }

  /**
   * Database và sự kiện outbox kẹt. Không ổn thì trả HTTP 503 (vẫn kèm nội dung) để Cron `curl -f` trên hosting và watchdog gửi thư báo.
   */
  @Get('services') @ParamTypes(Object)
  async services(@Res({ passthrough: true }) res: Response) {
    const started = Date.now();
    let up = false;
    let stuckEvents = 0;
    try {
      const [row] = await this.prisma.$queryRawUnsafe<Array<{ n: bigint | number }>>(STUCK_SQL);
      up = true;
      stuckEvents = Number(row?.n ?? 0);
    } catch {
      up = false;
    }
    const latencyMs = Date.now() - started;
    const status = up ? 'up' : 'down';
    const services = Object.fromEntries(DOMAINS.map((name) => [name, { status, latencyMs }]));
    const ok = up && stuckEvents === 0;
    if (!ok) res.status(503);
    return { status: ok ? 'ok' : 'degraded', database: { status, latencyMs }, services, stuckEvents };
  }
}

export interface MonolithOptions {
  /** Bật/tắt outbox relay (mặc định theo OUTBOX_RELAY_ENABLED !== 'false'). */
  relayEnabled?: boolean;
}

@Module({})
export class MonolithAppModule {
  /**
   * Dựng một app NestJS duy nhất gồm đủ 6 miền, một PrismaService (một connection pool),
   * một AuthGuardsModule và một MessagingModule chung (6 bảng outbox, 4 bảng inbox theo miền).
   */
  static forRoot(env: Env = process.env, options: MonolithOptions = {}): DynamicModule {
    const baseEnv: Env = {
      ...env,
      RABBITMQ_URL: env.RABBITMQ_URL ?? 'memory://',
    };
    const userCfg = userConfig(baseEnv);
    // Các miền khác chỉ xác thực JWT (mode verify) cần JWT_PUBLIC_KEY; tự điền từ khóa đã suy ra của user.
    const sharedEnv: Env = {
      ...baseEnv,
      JWT_PUBLIC_KEY: baseEnv.JWT_PUBLIC_KEY || userCfg.jwt.publicKey,
    };
    const affiliateCfg = affiliateConfig(sharedEnv);
    const catalogCfg = catalogConfig(sharedEnv);
    const orderingCfg = orderingConfig(sharedEnv);
    const customerCfg = customerConfig(sharedEnv);
    const trackingCfg = trackingConfig(sharedEnv);

    const relayEnabled = options.relayEnabled ?? (sharedEnv.OUTBOX_RELAY_ENABLED !== 'false');

    return {
      module: MonolithAppModule,
      imports: [
        DatabaseModule,
        AuthGuardsModule.forRoot(userCfg.jwt),
        MessagingModule.forRoot({
          serviceName: 'user',
          rabbitUrl: sharedEnv.RABBITMQ_URL!,
          prismaToken: PrismaService,
          outboxSchemas: ['user', 'affiliate', 'commission', 'catalog', 'ordering', 'customer'],
          inboxSchemas: ['user', 'commission', 'catalog', 'customer'],
          outboxTables: OUTBOX_TABLES,
          inboxTables: {
            user: 'user_inbox_events',
            commission: 'commission_inbox_events',
            catalog: 'catalog_inbox_events',
            customer: 'customer_inbox_events',
          },
          outboxSources: {
            user: 'user',
            affiliate: 'affiliate',
            commission: 'affiliate',
            catalog: 'catalog',
            ordering: 'ordering',
            customer: 'customer',
          },
          relay: { enabled: relayEnabled },
        }),
        UserDomainModule.forRoot(userCfg),
        AffiliateDomainModule.forRoot(affiliateCfg),
        CatalogDomainModule.forRoot(catalogCfg),
        OrderingDomainModule.forRoot(orderingCfg),
        CustomerDomainModule.forRoot(customerCfg),
        TrackingDomainModule.forRoot(trackingCfg),
      ],
      controllers: [MonolithHealthController],
    };
  }
}
