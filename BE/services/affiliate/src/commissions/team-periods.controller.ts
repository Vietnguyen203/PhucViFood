import { Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ParamTypes, ValidBody } from '@phucvi/shared-library/api';
import { CurrentUser, Roles, type AuthUser } from '@phucvi/shared-library/auth';
import { AffiliatesService } from '../affiliates/affiliates.service';
import { CreateTeamPeriodDto, PayTeamPeriodDto, UpdateTeamPeriodDto } from './dto';
import { TeamPeriodsService } from './team-periods.service';

/** Team Kinh Doanh xem hoa hồng theo kỳ của mình (kỳ chưa chốt không có số tiền). */
@Roles('AFFILIATE', 'TEAM')
@Controller('me/team-periods')
export class TeamPeriodsMeController {
  constructor(
    @Inject(TeamPeriodsService) private readonly periods: TeamPeriodsService,
    @Inject(AffiliatesService) private readonly affiliates: AffiliatesService,
  ) {}

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    const me = await this.affiliates.getMineOrThrow(user.id);
    return this.periods.listForAffiliate(me.id, false);
  }
}

/** Admin đặt kỳ hoa hồng cho team, chốt kỳ và đánh dấu đã chi. */
@Roles('ADMIN')
@Controller('team-periods')
export class TeamPeriodsAdminController {
  constructor(@Inject(TeamPeriodsService) private readonly periods: TeamPeriodsService) {}

  /** ?affiliateId= để xem các kỳ của một team; không có thì mọi kỳ (lọc ?status=OPEN|FINALIZED|PAID). */
  @Get() @ParamTypes(Object)
  list(@Query() query: Record<string, unknown>) {
    const affiliateId = typeof query.affiliateId === 'string' ? query.affiliateId : '';
    return /^[0-9a-f-]{36}$/i.test(affiliateId) ? this.periods.listForAffiliate(affiliateId, true) : this.periods.listAll(query.status);
  }

  @Post() @ParamTypes(Object, Object)
  create(@CurrentUser() admin: AuthUser, @ValidBody(CreateTeamPeriodDto) dto: CreateTeamPeriodDto) {
    return this.periods.create(admin.id, dto);
  }

  @Patch(':id') @ParamTypes(String, Object)
  update(@Param('id', new ParseUUIDPipe()) id: string, @ValidBody(UpdateTeamPeriodDto) dto: UpdateTeamPeriodDto) {
    return this.periods.update(id, dto);
  }

  @Delete(':id') @ParamTypes(String)
  remove(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.periods.remove(id);
  }

  @Post(':id/finalize') @HttpCode(200) @ParamTypes(Object, String)
  finalize(@CurrentUser() admin: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.periods.finalize(admin.id, id);
  }

  @Post(':id/pay') @HttpCode(200) @ParamTypes(Object, String, Object)
  pay(@CurrentUser() admin: AuthUser, @Param('id', new ParseUUIDPipe()) id: string, @ValidBody(PayTeamPeriodDto) dto: PayTeamPeriodDto) {
    return this.periods.pay(admin.id, id, dto);
  }
}
