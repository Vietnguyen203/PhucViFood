import { DynamicModule, Module } from '@nestjs/common';
import { createHealthController } from '@phucvi/shared-library/api';
import { AuthGuardsModule } from '@phucvi/shared-library/auth';
import { MessagingModule } from '@phucvi/shared-library/messaging';
import { APP_CONFIG, AppConfig } from './config/app-config';
import { ConsultationsModule } from './consultations/consultations.module';
import { CustomerPortModule } from './customers/customer.port';
import { CustomersModule } from './customers/customers.module';
import { PrismaModule } from './prisma/prisma.module';
import { PrismaService } from './prisma/prisma.service';

@Module({})
export class CustomerDomainModule {
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: CustomerDomainModule,
      imports: [CustomersModule, CustomerPortModule, ConsultationsModule],
      providers: [{ provide: APP_CONFIG, useValue: config }],
      exports: [APP_CONFIG],
      global: true,
    };
  }
}

@Module({})
export class AppModule {
  /** Truyền cấu hình đã kiểm tra vào, để test có thể dựng app riêng miền customer. */
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        PrismaModule,
        AuthGuardsModule.forRoot(config.jwt),
        MessagingModule.forRoot({
          serviceName: 'customer',
          rabbitUrl: config.rabbitUrl,
          prismaToken: PrismaService,
          outboxSchemas: ['customer'],
          inboxSchemas: ['customer'],
          outboxTables: { customer: 'customer_outbox_events' },
          inboxTables: { customer: 'customer_inbox_events' },
          relay: { enabled: config.relayEnabled },
        }),
        CustomerDomainModule.forRoot(config),
      ],
      controllers: [createHealthController('customer') as never],
    };
  }
}
