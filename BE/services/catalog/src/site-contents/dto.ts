import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsDefined, IsOptional, IsString, Length, ValidateIf, ValidateNested } from 'class-validator';
import { IsActionLink, IsBannerLink, IsImageRef, trim } from '../common/validators';

/** Rỗng thì coi như không nhập. */
const emptyToNull = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || null : value);

/** Khối "Câu chuyện thương hiệu" ở trang chủ. Đoạn văn tách bằng dòng trống. */
export class BrandStoryDto {
  /** Tắt thì trang chủ không hiện khối này. */
  @IsBoolean()
  isVisible!: boolean;

  /** Dòng nhỏ phía trên tiêu đề, vd "Câu chuyện Phúc Vị". */
  @IsOptional() @Transform(emptyToNull) @ValidateIf((_o, v) => v !== null) @IsString() @Length(1, 60)
  eyebrow?: string | null;

  @Transform(trim) @IsString() @Length(1, 120)
  title!: string;

  @Transform(trim) @IsString() @Length(1, 1500)
  body!: string;

  @IsOptional() @Transform(emptyToNull) @ValidateIf((_o, v) => v !== null) @IsImageRef()
  imageUrl?: string | null;

  /** Nút dẫn tới trang khác (vd /info/about); cần cả chữ trên nút và đường dẫn, hoặc bỏ trống cả hai. */
  // Không dùng @IsOptional ở hai trường nút: nó bỏ qua kiểm tra khi trống, nên thiếu một trong hai sẽ lọt.
  @Transform(emptyToNull) @ValidateIf((o: BrandStoryDto, v) => (v !== null && v !== undefined) || !!o.ctaUrl) @IsString() @Length(1, 40)
  ctaLabel?: string | null;

  @Transform(emptyToNull) @ValidateIf((o: BrandStoryDto, v) => (v !== null && v !== undefined) || !!o.ctaLabel) @IsBannerLink()
  ctaUrl?: string | null;
}

export type BrandStory = Required<{ [K in keyof BrandStoryDto]: BrandStoryDto[K] }>;

/** Một link trong dải dọc (vd "Tra cứu đơn hàng" → /orders). */
export class SideRailLinkDto {
  @Transform(trim) @IsString() @Length(1, 40)
  label!: string;

  @Transform(trim) @IsActionLink()
  url!: string;
}

/** Nội dung một dải dọc hai bên trang chủ. Có ảnh thì cả dải là ảnh (bấm ra đích của nút); không có ảnh thì hiện khối chữ. */
export class SideRailDto {
  @IsBoolean()
  isVisible!: boolean;

  @Transform(trim) @IsString() @Length(1, 60)
  title!: string;

  @IsOptional() @Transform(emptyToNull) @ValidateIf((_o, v) => v !== null) @IsString() @Length(1, 300)
  body?: string | null;

  @IsOptional() @Transform(emptyToNull) @ValidateIf((_o, v) => v !== null) @IsImageRef()
  imageUrl?: string | null;

  // Nút: cần cả chữ và đích, hoặc bỏ trống cả hai (xem BrandStoryDto).
  @Transform(emptyToNull) @ValidateIf((o: SideRailDto, v) => (v !== null && v !== undefined) || !!o.ctaUrl) @IsString() @Length(1, 40)
  ctaLabel?: string | null;

  @Transform(emptyToNull) @ValidateIf((o: SideRailDto, v) => (v !== null && v !== undefined) || !!o.ctaLabel) @IsActionLink()
  ctaUrl?: string | null;

  @IsOptional() @IsArray() @ArrayMaxSize(6) @ValidateNested({ each: true }) @Type(() => SideRailLinkDto)
  links?: SideRailLinkDto[];
}

/** Hai dải dọc: trái (mặc định Chăm sóc khách hàng), phải (mặc định Đăng ký CTV). */
export class SideRailsDto {
  @IsDefined() @ValidateNested() @Type(() => SideRailDto)
  left!: SideRailDto;

  @IsDefined() @ValidateNested() @Type(() => SideRailDto)
  right!: SideRailDto;
}

export interface SideRail {
  isVisible: boolean; title: string; body: string | null; imageUrl: string | null;
  ctaLabel: string | null; ctaUrl: string | null; links: Array<{ label: string; url: string }>;
}
export interface SideRails { left: SideRail; right: SideRail }
