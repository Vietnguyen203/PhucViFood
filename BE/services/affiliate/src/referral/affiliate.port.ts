import { Global, Inject, Injectable, Module } from '@nestjs/common';
import { AppException } from '@phucvi/shared-library/api';
import { AFFILIATE_PORT, validated, type AffiliatePort } from '@phucvi/shared-library/ports';
import { isUuid } from '@phucvi/shared-library/utils';
import { ReferralContextDto, ResolveAttributionDto } from './dto';
import { ReferralModule } from './referral.module';
import { ReferralService } from './referral.service';

/** Cổng affiliate cho ordering và tracking (thay API /internal/attribution, /internal/affiliates, /internal/referrals). */
@Injectable()
export class AffiliatePortImpl implements AffiliatePort {
  constructor(@Inject(ReferralService) private readonly referral: ReferralService) {}

  async resolveAttribution(body: unknown) {
    return this.referral.resolveAttribution(await validated(ResolveAttributionDto, body));
  }

  async byUser(userId: string) {
    if (!isUuid(userId)) throw AppException.validation([{ field: 'userId', messages: ['userId phải là UUID'] }]);
    const found = await this.referral.lookupByUser(userId);
    if (!found) throw AppException.notFound('Tài khoản này chưa có hồ sơ cộng tác viên');
    return found;
  }

  async referralContext(body: { code: string; channel?: string }) {
    return this.referral.referralContext(await validated(ReferralContextDto, body));
  }
}

@Global()
@Module({ imports: [ReferralModule], providers: [AffiliatePortImpl, { provide: AFFILIATE_PORT, useExisting: AffiliatePortImpl }], exports: [AFFILIATE_PORT] })
export class AffiliatePortModule {}
