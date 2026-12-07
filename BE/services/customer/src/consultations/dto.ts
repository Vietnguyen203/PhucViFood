import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { ConsultationStatusCodec } from '@phucvi/shared-library/contracts';
import { IsVnPhone, trim } from '../common/validators';

/** Khách để lại SĐT ở trang chủ để được gọi tư vấn. */
export class CreateConsultationDto {
  @Transform(trim) @IsString() @IsVnPhone()
  phone!: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(300)
  note?: string;

  /** Trang khách đang xem khi gửi (vd "/"), để admin biết nguồn. */
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200)
  sourcePath?: string;
}

/** Admin cập nhật trạng thái và ghi chú sau khi gọi. */
export class UpdateConsultationDto {
  @IsOptional() @IsIn(ConsultationStatusCodec.names)
  status?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(500)
  adminNote?: string;
}
