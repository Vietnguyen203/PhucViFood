import { DynamicModule, Module } from '@nestjs/common';
import { createHealthController } from '@phucvi/shared-library/api';
import { AuthGuardsModule } from '@phucvi/shared-library/auth';
import { MessagingModule } from '@phucvi/shared-library/messaging';
import { AuthModule } from './auth/auth.module';
import { APP_CONFIG, AppConfig } from './config/app-config';
import { PrismaModule } from './prisma/prisma.module';
import { PrismaService } from './prisma/prisma.service';
import { UsersModule } from './users/users.module';

@Module({})
export class UserDomainModule {
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: UserDomainModule,
      imports: [AuthModule, UsersModule],
      providers: [{ provide: APP_CONFIG, useValue: config }],
      exports: [APP_CONFIG],
      global: true,
    };
  }
}

@Module({})
export class AppModule {
  /** Truyền cấu hình đã kiểm tra vào, để test có thể dựng app riêng miền user. */
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        PrismaModule,
        AuthGuardsModule.forRoot(config.jwt),
        MessagingModule.forRoot({
          serviceName: 'user',
          rabbitUrl: config.rabbitUrl,
          prismaToken: PrismaService,
          outboxSchemas: ['user'],
          inboxSchemas: ['user'],
          outboxTables: { user: 'user_outbox_events' },
          inboxTables: { user: 'user_inbox_events' },
          relay: { enabled: config.relayEnabled },
        }),
        UserDomainModule.forRoot(config),
      ],
      controllers: [createHealthController('user') as never],
    };
  }
}
