import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { TrackingEventTypeCodec } from '@phucvi/shared-library/contracts';
import { trimLower } from '../common/validators';

/** Người xem bấm link CTV /r/{mã}?c={kênh}; web gọi API này rồi lưu cookie theo kết quả trả về. */
export class ClickDto {
  @Transform(trimLower) @IsString() @MaxLength(32)
  code!: string;

  @IsOptional() @Transform(trimLower) @IsString() @MaxLength(50)
  channel?: string;

  /** Mã người xem lấy từ cookie; bỏ trống thì server cấp mới. */
  @IsOptional() @IsUUID()
  visitorId?: string;

  @IsString() @MaxLength(500)
  landingPath!: string;
}

/** Nguồn truy cập web tự nhận: chữ thường, số, _ hoặc - (facebook, google, direct...). */
const SOURCE_REGEX = /^[a-z0-9_-]{1,50}$/;

/** Một lượt vào web (mọi khách). Có link CTV còn hạn thì gửi kèm mã và kênh. */
export class VisitDto {
  @IsUUID()
  visitorId!: string;

  @IsOptional() @Transform(trimLower) @IsString() @MaxLength(32)
  code?: string;

  @IsOptional() @Transform(trimLower) @IsString() @MaxLength(50)
  channel?: string;

  @Transform(trimLower) @IsString() @Matches(SOURCE_REGEX)
  source!: string;

  @IsString() @MaxLength(500)
  landingPath!: string;
}

/** Tương tác của khách. Có mã CTV thì tính cho CTV; không có thì ghi là khách tự vào kèm nguồn. */
export class TrackEventDto {
  @IsOptional() @Transform(trimLower) @IsString() @MaxLength(32)
  code?: string;

  @IsOptional() @Transform(trimLower) @IsString() @Matches(SOURCE_REGEX)
  source?: string;

  @IsUUID()
  visitorId!: string;

  @IsIn(TrackingEventTypeCodec.names as string[])
  type!: string;

  @IsOptional() @IsUUID()
  productId?: string;

  @IsOptional() @Transform(trimLower) @IsString() @MaxLength(50)
  channel?: string;
}
