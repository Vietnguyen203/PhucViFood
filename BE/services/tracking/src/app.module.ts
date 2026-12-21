import { DynamicModule, Module } from '@nestjs/common';
import { createHealthController } from '@phucvi/shared-library/api';
import { AuthGuardsModule } from '@phucvi/shared-library/auth';
import { APP_CONFIG, AppConfig } from './config/app-config';
import { PrismaModule } from './prisma/prisma.module';
import { TrackingModule } from './tracking/tracking.module';

@Module({})
export class TrackingDomainModule {
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: TrackingDomainModule,
      imports: [TrackingModule],
      providers: [{ provide: APP_CONFIG, useValue: config }],
      exports: [APP_CONFIG],
      global: true,
    };
  }
}

@Module({})
export class AppModule {
  /** Truyền cấu hình đã kiểm tra vào, để test có thể dựng app riêng miền tracking. */
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [PrismaModule, AuthGuardsModule.forRoot(config.jwt), TrackingDomainModule.forRoot(config)],
      controllers: [createHealthController('tracking') as never],
    };
  }
}
