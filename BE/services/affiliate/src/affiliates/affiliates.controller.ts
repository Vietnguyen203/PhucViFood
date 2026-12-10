import { Controller, Get, HttpCode, Inject, Param, Patch, Post, Put, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ParamTypes, ValidBody } from '@phucvi/shared-library/api';
import { CurrentUser, Roles, type AuthUser } from '@phucvi/shared-library/auth';
import { AffiliatesService } from './affiliates.service';
import { IdCardService, parseSide } from './id-card.service';
import { ApproveDto, CreateProfileDto, NoteDto, UpdateProfileDto } from './dto';

/** Người đăng ký CTV tự quản lý hồ sơ của mình: lúc chờ duyệt là tài khoản KHÁCH, được duyệt thì thành tài khoản CTV. */
@Roles('AFFILIATE', 'TEAM', 'CUSTOMER')
@Controller('me/affiliate')
export class AffiliateMeController {
  constructor(
    @Inject(AffiliatesService) private readonly affiliates: AffiliatesService,
    @Inject(IdCardService) private readonly idCards: IdCardService,
  ) {}

  @Get()
  get(@CurrentUser() user: AuthUser) {
    return this.affiliates.getMine(user.id);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @ValidBody(CreateProfileDto) dto: CreateProfileDto) {
    return this.affiliates.createProfile(user, dto);
  }

  @Patch()
  update(@CurrentUser() user: AuthUser, @ValidBody(UpdateProfileDto) dto: UpdateProfileDto) {
    return this.affiliates.updateMine(user.id, dto);
  }

  /** Tải ảnh CCCD một mặt (front | back): thân yêu cầu là ảnh thô, Content-Type image/png, image/jpeg hoặc image/webp. Làm được cả trước khi lập hồ sơ. */
  @Put('id-card/:side') @ParamTypes(Object, String, Object)
  uploadIdCard(@CurrentUser() user: AuthUser, @Param('side') side: string, @Req() req: Request) {
    return this.affiliates.uploadIdCard(user.id, parseSide(side), req);
  }

  /** CTV xem lại ảnh CCCD của mình. */
  @Get('id-card/:side') @ParamTypes(Object, String, Object)
  async idCard(@CurrentUser() user: AuthUser, @Param('side') side: string, @Res() res: Response) {
    sendPrivateImage(res, await this.idCards.open(user.id, parseSide(side)));
  }
}

/** Ảnh nhạy cảm: không cho trình duyệt hay proxy lưu lại. */
function sendPrivateImage(res: Response, img: { stream: NodeJS.ReadableStream; size: number; contentType: string }): void {
  res.setHeader('Content-Type', img.contentType);
  res.setHeader('Content-Length', String(img.size));
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  img.stream.pipe(res);
}

/** Admin duyệt và quản lý trạng thái CTV. Danh sách, chi tiết, chỉnh hợp đồng do CRUD tự sinh (xem module). */
@Roles('ADMIN')
@Controller('affiliates')
export class AffiliateActionsController {
  constructor(@Inject(AffiliatesService) private readonly affiliates: AffiliatesService) {}

  @Post(':id/approve') @HttpCode(200) @ParamTypes(String, Object)
  approve(@Param('id') id: string, @ValidBody(ApproveDto) dto: ApproveDto) {
    return this.affiliates.approve(id, dto);
  }

  @Post(':id/reject') @HttpCode(200) @ParamTypes(String, Object)
  reject(@Param('id') id: string, @ValidBody(NoteDto) dto: NoteDto) {
    return this.affiliates.reject(id, dto);
  }

  @Post(':id/suspend') @HttpCode(200) @ParamTypes(String, Object)
  suspend(@Param('id') id: string, @ValidBody(NoteDto) dto: NoteDto) {
    return this.affiliates.suspend(id, dto);
  }

  @Post(':id/reactivate') @HttpCode(200) @ParamTypes(String, Object)
  reactivate(@Param('id') id: string, @ValidBody(NoteDto) dto: NoteDto) {
    return this.affiliates.reactivate(id, dto);
  }

  /** Admin xem ảnh CCCD của CTV để duyệt hồ sơ. */
  @Get(':id/id-card/:side') @ParamTypes(String, String, Object)
  async idCard(@Param('id') id: string, @Param('side') side: string, @Res() res: Response) {
    sendPrivateImage(res, await this.affiliates.openIdCardOf(id, parseSide(side)));
  }
}
