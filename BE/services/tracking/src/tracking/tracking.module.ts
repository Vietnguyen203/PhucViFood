import { Module } from '@nestjs/common';
import { AffiliateClient } from '../clients/affiliate.client';
import { AdminSourcesController, PublicTrackingController, StatsController } from './tracking.controller';
import { TrackingService } from './tracking.service';

@Module({
  controllers: [PublicTrackingController, StatsController, AdminSourcesController],
  providers: [TrackingService, AffiliateClient],
})
export class TrackingModule {}
