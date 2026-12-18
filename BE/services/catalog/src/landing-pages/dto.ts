import { Transform } from 'class-transformer';
import { LandingTheme } from '@phucvi/shared-library/contracts';
import { IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, Length, Max, Min, ValidateIf } from 'class-validator';
import { IsImageRef, IsSlug, trim, trimLower } from '../common/validators';

/** Danh sách khối kiểm tra chi tiết ở blocks.ts (parseLandingBlocks), lỗi trả về theo vị trí khối. */
export class CreateLandingPageDto {
  @Transform(trim) @IsString() @Length(1, 200)
  title!: string;

  /** Bỏ trống thì tự sinh từ tiêu đề (không dấu). Trang hiện ở /landing/<slug>. */
  @IsOptional() @Transform(trimLower) @IsString() @IsSlug()
  slug?: string;

  /** Mô tả ngắn cho Google và khi chia sẻ link. */
  @IsOptional() @Transform(trim) @IsString() @Length(0, 300)
  seoDescription?: string;

  /** Ảnh khi chia sẻ link; chuỗi rỗng để bỏ. */
  @IsOptional() @ValidateIf((_, v) => v !== '') @IsImageRef()
  coverImageUrl?: string;

  /** Nền chìm: ảnh mờ phủ cả trang; chuỗi rỗng để bỏ. */
  @IsOptional() @ValidateIf((_, v) => v !== '') @IsImageRef()
  backgroundImageUrl?: string;

  /** Độ đậm ảnh nền, phần trăm (5..100; 100 = rõ hẳn). */
  @IsOptional() @IsInt() @Min(5) @Max(100)
  backgroundOpacity?: number;

  @IsArray()
  blocks!: unknown[];

  /** Chủ đề màu theo sự kiện (DEFAULT, TET, MID_AUTUMN, NOEL, VALENTINE); bỏ trống khi tạo = DEFAULT. */
  @IsOptional() @IsIn(Object.values(LandingTheme))
  theme?: LandingTheme;

  /** Bật = khách thấy; ngày đăng được đặt lần đầu bật. */
  @IsOptional() @IsBoolean()
  isPublished?: boolean;
}

export class UpdateLandingPageDto {
  @IsOptional() @Transform(trim) @IsString() @Length(1, 200)
  title?: string;

  @IsOptional() @Transform(trimLower) @IsString() @IsSlug()
  slug?: string;

  @IsOptional() @Transform(trim) @IsString() @Length(0, 300)
  seoDescription?: string;

  @IsOptional() @ValidateIf((_, v) => v !== '') @IsImageRef()
  coverImageUrl?: string;

  /** Nền chìm: ảnh mờ phủ cả trang; chuỗi rỗng để bỏ. */
  @IsOptional() @ValidateIf((_, v) => v !== '') @IsImageRef()
  backgroundImageUrl?: string;

  /** Độ đậm ảnh nền, phần trăm (5..100; 100 = rõ hẳn). */
  @IsOptional() @IsInt() @Min(5) @Max(100)
  backgroundOpacity?: number;

  @IsOptional() @IsArray()
  blocks?: unknown[];

  /** Chủ đề màu theo sự kiện (DEFAULT, TET, MID_AUTUMN, NOEL, VALENTINE); bỏ trống khi tạo = DEFAULT. */
  @IsOptional() @IsIn(Object.values(LandingTheme))
  theme?: LandingTheme;

  @IsOptional() @IsBoolean()
  isPublished?: boolean;
}
