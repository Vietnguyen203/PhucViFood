import { Module } from '@nestjs/common';
import { AdminConsultationsController, PublicConsultationsController } from './consultations.controller';
import { ConsultationsService } from './consultations.service';

/** Yêu cầu tư vấn: khách để lại SĐT ở trang chủ, admin gọi lại. */
@Module({
  controllers: [PublicConsultationsController, AdminConsultationsController],
  providers: [ConsultationsService],
})
export class ConsultationsModule {}
