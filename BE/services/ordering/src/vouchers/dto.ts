import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsISO8601, IsOptional, IsString, Length, Matches, Max, MaxLength, Min } from 'class-validator';
import { trim } from '../common/validators';

const upper = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);
const MONEY_MAX = 1_000_000_000_000; // 1000 tỷ, đủ rộng và vẫn là số nguyên an toàn

export class CreateVoucherDto {
  /** Chữ in hoa, số, gạch ngang hoặc gạch dưới, 3-32 ký tự. Gõ chữ thường sẽ tự đổi sang in hoa. */
  @Transform(upper) @IsString() @Matches(/^[A-Z0-9_-]{3,32}$/, { message: 'mã gồm 3-32 ký tự: chữ, số, gạch ngang hoặc gạch dưới' })
  code!: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(120)
  description?: string | null;

  @IsIn(['PERCENT', 'FIXED'])
  discountType!: 'PERCENT' | 'FIXED';

  /** PERCENT: 1-100; FIXED: số tiền VND. */
  @IsInt() @Min(1) @Max(MONEY_MAX)
  discountValue!: number;

  /** Trần số tiền giảm (hữu ích cho PERCENT); bỏ trống = không trần. */
  @IsOptional() @IsInt() @Min(1) @Max(MONEY_MAX)
  maxDiscount?: number | null;

  @IsOptional() @IsInt() @Min(0) @Max(MONEY_MAX)
  minSubtotal?: number;

  /** Tổng lượt dùng tối đa; bỏ trống = không giới hạn. */
  @IsOptional() @IsInt() @Min(1) @Max(1_000_000_000)
  usageLimit?: number | null;

  @IsOptional() @IsISO8601()
  startsAt?: string | null;

  @IsOptional() @IsISO8601()
  endsAt?: string | null;

  @IsOptional() @IsBoolean()
  isActive?: boolean;
}

/** Mã không đổi sau khi tạo (đơn cũ lưu mã làm bằng chứng). */
export class UpdateVoucherDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(120)
  description?: string | null;

  @IsOptional() @IsIn(['PERCENT', 'FIXED'])
  discountType?: 'PERCENT' | 'FIXED';

  @IsOptional() @IsInt() @Min(1) @Max(MONEY_MAX)
  discountValue?: number;

  @IsOptional() @IsInt() @Min(1) @Max(MONEY_MAX)
  maxDiscount?: number | null;

  @IsOptional() @IsInt() @Min(0) @Max(MONEY_MAX)
  minSubtotal?: number;

  @IsOptional() @IsInt() @Min(1) @Max(1_000_000_000)
  usageLimit?: number | null;

  @IsOptional() @IsISO8601()
  startsAt?: string | null;

  @IsOptional() @IsISO8601()
  endsAt?: string | null;

  @IsOptional() @IsBoolean()
  isActive?: boolean;
}

/** Khách kiểm tra mã ở bước thanh toán; subtotal chỉ để xem trước, khi đặt đơn server tính lại từ giá thật. */
export class CheckVoucherDto {
  @Transform(upper) @IsString() @Length(1, 32)
  code!: string;

  @IsInt() @Min(0) @Max(MONEY_MAX)
  subtotal!: number;
}
