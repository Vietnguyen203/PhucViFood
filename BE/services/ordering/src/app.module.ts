import { DynamicModule, Module } from '@nestjs/common';
import { createHealthController } from '@phucvi/shared-library/api';
import { AuthGuardsModule } from '@phucvi/shared-library/auth';
import { MessagingModule } from '@phucvi/shared-library/messaging';
import { APP_CONFIG, AppConfig } from './config/app-config';
import { OrdersModule } from './orders/orders.module';
import { PrismaModule } from './prisma/prisma.module';
import { PrismaService } from './prisma/prisma.service';
import { OrdersPortModule } from './stats/orders.port';
import { VouchersModule } from './vouchers/vouchers.module';

@Module({})
export class OrderingDomainModule {
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: OrderingDomainModule,
      imports: [OrdersModule, OrdersPortModule, VouchersModule],
      providers: [{ provide: APP_CONFIG, useValue: config }],
      exports: [APP_CONFIG],
      global: true,
    };
  }
}

@Module({})
export class AppModule {
  /** Truyền cấu hình đã kiểm tra vào, để test có thể dựng app riêng miền ordering. */
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        PrismaModule,
        AuthGuardsModule.forRoot(config.jwt),
        MessagingModule.forRoot({
          serviceName: 'ordering',
          rabbitUrl: config.rabbitUrl,
          prismaToken: PrismaService,
          outboxSchemas: ['ordering'],
          outboxTables: { ordering: 'ordering_outbox_events' },
          relay: { enabled: config.relayEnabled },
        }),
        OrderingDomainModule.forRoot(config),
      ],
      controllers: [createHealthController('ordering') as never],
    };
  }
}
