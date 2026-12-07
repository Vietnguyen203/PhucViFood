import { Controller, Get, HttpCode, Inject, Param, Patch, Post, Query } from '@nestjs/common';
import { ParamTypes, ValidBody } from '@phucvi/shared-library/api';
import { CurrentUser, Public, Roles, type AuthUser } from '@phucvi/shared-library/auth';
import { ConsultationsService } from './consultations.service';
import { CreateConsultationDto, UpdateConsultationDto } from './dto';

/** Trang chủ: khách để lại SĐT để được gọi tư vấn (không cần đăng nhập; gateway giới hạn số lần gửi). */
@Public()
@Controller('public/consultation-requests')
export class PublicConsultationsController {
  constructor(@Inject(ConsultationsService) private readonly consultations: ConsultationsService) {}

  @Post() @HttpCode(201)
  create(@ValidBody(CreateConsultationDto) dto: CreateConsultationDto) {
    return this.consultations.create(dto);
  }
}

/** Admin xem và cập nhật yêu cầu tư vấn. */
@Roles('ADMIN')
@Controller('consultation-requests')
export class AdminConsultationsController {
  constructor(@Inject(ConsultationsService) private readonly consultations: ConsultationsService) {}

  @Get() @ParamTypes(Object)
  list(@Query() query: Record<string, unknown>) {
    return this.consultations.list(query);
  }

  /** Khai báo trước ':id'. */
  @Get('pending-count')
  pendingCount() {
    return this.consultations.pendingCount();
  }

  @Patch(':id') @ParamTypes(String, Object, Object)
  update(@Param('id') id: string, @ValidBody(UpdateConsultationDto) dto: UpdateConsultationDto, @CurrentUser() admin: AuthUser) {
    return this.consultations.update(id, dto, admin.id);
  }
}
