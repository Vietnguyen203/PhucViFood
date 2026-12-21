import { DynamicModule, Module } from '@nestjs/common';
import { createHealthController } from '@phucvi/shared-library/api';
import { AuthGuardsModule } from '@phucvi/shared-library/auth';
import { MessagingModule } from '@phucvi/shared-library/messaging';
import { APP_CONFIG, AppConfig } from './config/app-config';
import { BannersModule } from './banners/banners.module';
import { ContentVersionModule } from './content/content-version.module';
import { CreatorsModule } from './creators/creators.module';
import { PrismaModule } from './prisma/prisma.module';
import { ArticlesModule } from './articles/articles.module';
import { LandingPagesModule } from './landing-pages/landing-pages.module';
import { SeoModule } from './seo/seo.controller';
import { ShortcutsModule } from './shortcuts/shortcuts.module';
import { SiteContentsModule } from './site-contents/site-contents.module';
import { CatalogSettingsModule } from './settings/catalog-settings.module';
import { VideosModule } from './videos/videos.module';
import { PrismaService } from './prisma/prisma.service';
import { ProductsModule } from './products/products.module';
import { StockModule } from './stock/stock.module';
import { StockPortModule } from './stock/stock.port';
import { UploadsModule } from './uploads/uploads.module';

@Module({})
export class CatalogDomainModule {
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: CatalogDomainModule,
      imports: [
        CatalogSettingsModule,
        ProductsModule,
        StockModule,
        StockPortModule,
        UploadsModule,
        ContentVersionModule,
        BannersModule,
        CreatorsModule,
        ShortcutsModule,
        SiteContentsModule,
        ArticlesModule,
        LandingPagesModule,
        SeoModule,
        VideosModule,
      ],
      providers: [{ provide: APP_CONFIG, useValue: config }],
      exports: [APP_CONFIG],
      global: true,
    };
  }
}

@Module({})
export class AppModule {
  /** Truyền cấu hình đã kiểm tra vào, để test có thể dựng app riêng miền catalog. */
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        PrismaModule,
        AuthGuardsModule.forRoot(config.jwt),
        MessagingModule.forRoot({
          serviceName: 'catalog',
          rabbitUrl: config.rabbitUrl,
          prismaToken: PrismaService,
          outboxSchemas: ['catalog'],
          inboxSchemas: ['catalog'],
          outboxTables: { catalog: 'catalog_outbox_events' },
          inboxTables: { catalog: 'catalog_inbox_events' },
          relay: { enabled: config.relayEnabled },
        }),
        CatalogDomainModule.forRoot(config),
      ],
      controllers: [createHealthController('catalog') as never],
    };
  }
}
