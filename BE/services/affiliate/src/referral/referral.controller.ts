import { Controller, Get, Inject, Param } from '@nestjs/common';
import { ParamTypes } from '@phucvi/shared-library/api';
import { Public } from '@phucvi/shared-library/auth';
import { ReferralService } from './referral.service';

/** API công khai cho web bán hàng (không cần đăng nhập). Lượt bấm link giới thiệu do service tracking ghi (POST /public/referrals/click). */
@Public()
@Controller('public/referrals')
export class PublicReferralController {
  constructor(@Inject(ReferralService) private readonly referral: ReferralService) {}

  /** Kiểm tra mã khách nhập ở thanh toán còn hiệu lực không. */
  @Get(':code') @ParamTypes(String)
  validate(@Param('code') code: string) {
    return this.referral.validate(code);
  }
}
