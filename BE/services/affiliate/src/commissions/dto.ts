import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min } from 'class-validator';
import { TeamPeriodTypeCodec } from '@phucvi/shared-library/contracts';
import { trim } from '../common/validators';

/** Admin miễn trừ một khoản trừ: bắt buộc ghi lý do để đối soát. */
export class WaiveAdjustmentDto {
  @Transform(trim) @IsString() @Length(3, 255)
  reason!: string;
}

export class CreatePayoutDto {
  @IsUUID()
  affiliateId!: string;

  /** Chỉ chi các hoa hồng này; bỏ trống = tất cả hoa hồng đã xác nhận của CTV. */
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @IsUUID('all', { each: true })
  commissionIds?: string[];

  /** Mã giao dịch ngân hàng. */
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100)
  paymentReference?: string;

  @IsOptional() @IsString() @MaxLength(500)
  note?: string;
}

/** CTV gửi yêu cầu rút: số tiền do hệ thống tính (toàn bộ số dư rút được), CTV chỉ có thể kèm lời nhắn. */
export class CreatePayoutRequestDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(300)
  note?: string;
}

export class ApprovePayoutRequestDto {
  /** Mã giao dịch ngân hàng của lần chuyển tiền. */
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100)
  paymentReference?: string;

  @IsOptional() @IsString() @MaxLength(500)
  note?: string;
}

/** Từ chối bắt buộc ghi lý do để CTV biết và để đối soát. */
export class RejectPayoutRequestDto {
  @Transform(trim) @IsString() @Length(3, 255)
  reason!: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Admin đặt kỳ hoa hồng cho team: loại kỳ, ngày đầu kỳ và tỷ lệ (bps, 500 = 5%). */
export class CreateTeamPeriodDto {
  @IsUUID()
  affiliateId!: string;

  @IsIn(TeamPeriodTypeCodec.names as string[])
  periodType!: string;

  @Matches(DATE, { message: 'Ngày đầu kỳ phải có dạng YYYY-MM-DD' })
  periodStart!: string;

  @IsInt() @Min(0) @Max(10_000)
  rateBps!: number;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(500)
  note?: string;
}

/** Sửa tỷ lệ hoặc ghi chú khi kỳ chưa chốt. */
export class UpdateTeamPeriodDto {
  @IsOptional() @IsInt() @Min(0) @Max(10_000)
  rateBps?: number;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(500)
  note?: string;
}

export class PayTeamPeriodDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100)
  paymentReference?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(500)
  note?: string;
}
