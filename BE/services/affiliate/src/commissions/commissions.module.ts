import { Module } from '@nestjs/common';
import { Roles } from '@phucvi/shared-library/auth';
import { createCrudController } from '@phucvi/shared-library/crud';
import { AffiliatesModule } from '../affiliates/affiliates.module';
import { ReferralModule } from '../referral/referral.module';
import { ADJUSTMENTS_SERVICE, AdjustmentsService } from './adjustments.service';
import { CommissionConsumer } from './commission.consumer';
import { CommissionEventsService } from './commission-events.service';
import { OrderingClient } from '../clients/ordering.client';
import { TeamPeriodsAdminController, TeamPeriodsMeController } from './team-periods.controller';
import { TeamPeriodsService } from './team-periods.service';
import { CommissionNotifier } from './commission-notifier';
import { MoneyNotifier } from './money-notifier';
import { COMMISSIONS_SERVICE, CommissionsService } from './commissions.service';
import {
  AdjustmentsActionsController, AdjustmentsMeController, CommissionsActionsController, CommissionsMeController, PayoutRequestsActionsController,
  PayoutRequestsMeController, PayoutsActionsController, PayoutsMeController,
} from './commissions.controller';
import { CreatePayoutDto, WaiveAdjustmentDto } from './dto';
import { PAYOUT_REQUESTS_SERVICE, PayoutRequestsService } from './payout-requests.service';
import { PAYOUTS_SERVICE, PayoutsService } from './payouts.service';

// ADMIN: danh sách và chi tiết hoa hồng, đợt chi trả (chỉ đọc; thay đổi qua hành động riêng hoặc sự kiện).
const CommissionsAdminCrud = createCrudController({
  path: 'commissions', service: COMMISSIONS_SERVICE, createDto: CreatePayoutDto,
  routes: { create: false, update: false, remove: false }, decorators: [Roles('ADMIN')],
});
const PayoutsAdminCrud = createCrudController({
  path: 'payouts', service: PAYOUTS_SERVICE, createDto: CreatePayoutDto,
  routes: { create: false, update: false, remove: false }, decorators: [Roles('ADMIN')],
});

const PayoutRequestsAdminCrud = createCrudController({
  path: 'payout-requests', service: PAYOUT_REQUESTS_SERVICE, createDto: CreatePayoutDto,
  routes: { create: false, update: false, remove: false }, decorators: [Roles('ADMIN')],
});

const AdjustmentsAdminCrud = createCrudController({
  path: 'adjustments', service: ADJUSTMENTS_SERVICE, createDto: WaiveAdjustmentDto,
  routes: { create: false, update: false, remove: false }, decorators: [Roles('ADMIN')],
});

@Module({
  imports: [AffiliatesModule, ReferralModule],
  controllers: [
    CommissionsMeController, CommissionsActionsController, PayoutsMeController, PayoutsActionsController,
    AdjustmentsMeController, AdjustmentsActionsController, PayoutRequestsMeController, PayoutRequestsActionsController,
    TeamPeriodsMeController, TeamPeriodsAdminController,
    CommissionsAdminCrud as never, PayoutsAdminCrud as never, AdjustmentsAdminCrud as never, PayoutRequestsAdminCrud as never,
  ],
  providers: [
    OrderingClient, TeamPeriodsService,
    CommissionNotifier, MoneyNotifier, CommissionsService, PayoutsService, PayoutRequestsService, AdjustmentsService, CommissionEventsService, CommissionConsumer,
    { provide: COMMISSIONS_SERVICE, useExisting: CommissionsService },
    { provide: PAYOUTS_SERVICE, useExisting: PayoutsService },
    { provide: ADJUSTMENTS_SERVICE, useExisting: AdjustmentsService },
    { provide: PAYOUT_REQUESTS_SERVICE, useExisting: PayoutRequestsService },
  ],
  exports: [CommissionsService, CommissionEventsService],
})
export class CommissionsModule {}
