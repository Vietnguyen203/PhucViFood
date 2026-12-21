import { Module } from '@nestjs/common';
import { PublicReferralController } from './referral.controller';
import { ReferralService } from './referral.service';
import { AffiliateSettingsController } from './settings.controller';
import { SettingsService } from './settings.service';

@Module({
  controllers: [PublicReferralController, AffiliateSettingsController],
  providers: [ReferralService, SettingsService],
  exports: [ReferralService, SettingsService],
})
export class ReferralModule {}
