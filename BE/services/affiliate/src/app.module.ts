import { DynamicModule, Module } from '@nestjs/common';
import { createHealthController } from '@phucvi/shared-library/api';
import { AuthGuardsModule } from '@phucvi/shared-library/auth';
import { MessagingModule } from '@phucvi/shared-library/messaging';
import { AffiliatesModule } from './affiliates/affiliates.module';
import { CommissionsModule } from './commissions/commissions.module';
import { APP_CONFIG, AppConfig } from './config/app-config';
import { LinksModule } from './links/links.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PrismaModule } from './prisma/prisma.module';
import { PrismaService } from './prisma/prisma.service';
import { AffiliatePortModule } from './referral/affiliate.port';
import { ReferralModule } from './referral/referral.module';

@Module({})
export class AffiliateDomainModule {
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: AffiliateDomainModule,
      imports: [AffiliatesModule, LinksModule, ReferralModule, AffiliatePortModule, CommissionsModule, NotificationsModule],
      providers: [{ provide: APP_CONFIG, useValue: config }],
      exports: [APP_CONFIG],
      global: true,
    };
  }
}

@Module({})
export class AppModule {
  /** Truyền cấu hình đã kiểm tra vào, để test có thể dựng app riêng miền affiliate. */
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        PrismaModule,
        AuthGuardsModule.forRoot(config.jwt),
        MessagingModule.forRoot({
          serviceName: 'affiliate',
          rabbitUrl: config.rabbitUrl,
          prismaToken: PrismaService,
          outboxSchemas: ['affiliate', 'commission'],
          inboxSchemas: ['commission'],
          outboxTables: { affiliate: 'affiliate_outbox_events', commission: 'commission_outbox_events' },
          inboxTables: { commission: 'commission_inbox_events' },
          relay: { enabled: config.relayEnabled },
        }),
        AffiliateDomainModule.forRoot(config),
      ],
      controllers: [createHealthController('affiliate') as never],
    };
  }
}
