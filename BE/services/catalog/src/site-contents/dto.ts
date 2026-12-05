import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, Length, ValidateIf } from 'class-validator';
import { IsBannerLink, IsImageRef, trim } from '../common/validators';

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
