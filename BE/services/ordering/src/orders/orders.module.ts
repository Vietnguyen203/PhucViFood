import { Module } from '@nestjs/common';
import { INTERNAL_API_KEY, InternalKeyGuard } from '@phucvi/shared-library/auth';
import { AffiliateClient, CatalogClient, CustomerClient } from '../clients/clients';
import { createMailer, MAILER } from '@phucvi/shared-library/mail';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { OrderSettingsController } from '../settings/settings.controller';
import { SettingsService } from '../settings/settings.service';
import { AdminStatsService } from '../stats/admin-stats.service';
import { OrderStatsService } from '../stats/order-stats.service';
import { CustomerStatsController, InternalAffiliateRevenueController, InternalOrdersController } from '../stats/stats.controller';
import { BankTransactionsController, PaymentOptionsController, SepayController, VnpayController } from '../payments/payments.controller';
import { SepayService } from '../payments/sepay.service';
import { VnpayService } from '../payments/vnpay.service';
import { AffiliateCustomersService } from '../stats/affiliate-customers.service';
import { AdminOrdersController, AffiliateCustomersController, AffiliateOrdersController, MyOrdersController, PublicOrdersController } from './orders.controller';
import { CustomerOrderHub } from './customer-order-hub';
import { OrderExpiryService } from './order-expiry.service';
import { OrderNotifier } from './order-notifier.service';
import { OrderPlacementService } from './order-placement.service';
import { AffiliateOrdersService, MyOrdersService, OrdersService, TeamOrdersService } from './orders.service';

@Module({
  controllers: [PaymentOptionsController, VnpayController, SepayController, BankTransactionsController, PublicOrdersController, AdminOrdersController, AffiliateOrdersController, AffiliateCustomersController, MyOrdersController, CustomerStatsController, InternalOrdersController, InternalAffiliateRevenueController, OrderSettingsController],
  providers: [
    AffiliateCustomersService,
    AdminStatsService, VnpayService, SepayService,
    OrderPlacementService, CustomerOrderHub, OrderNotifier, OrdersService, AffiliateOrdersService, TeamOrdersService, MyOrdersService, SettingsService, OrderStatsService, OrderExpiryService,
    CatalogClient, AffiliateClient, CustomerClient, InternalKeyGuard,
    { provide: MAILER, useFactory: (config: AppConfig) => createMailer(config.mail), inject: [APP_CONFIG] },
    { provide: INTERNAL_API_KEY, useFactory: (config: AppConfig) => config.internalApiKey, inject: [APP_CONFIG] },
  ],
  exports: [OrdersService, OrderExpiryService, VnpayService],
})
export class OrdersModule {}
