import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsInt, IsOptional, IsString, IsUUID, Length, Max, Min } from 'class-validator';
import { IsImageRef, IsVideoUrl, trim } from '../common/validators';

/** Số sản phẩm tối đa một video gắn vào (khớp CHECK trong DB). */
export const MAX_VIDEO_PRODUCTS = 20;

export class CreateVideoDto {
  @Transform(trim) @IsString() @Length(1, 100)
  title!: string;

  /** Link video bất kỳ (YouTube, Vimeo, TikTok, Facebook, tệp .mp4...). */
  @Transform(trim) @IsVideoUrl()
  videoUrl!: string;

  /** Ảnh bìa tùy chọn (link http(s) hoặc ảnh đã tải lên). */
  @IsOptional() @IsImageRef()
  thumbnailUrl?: string | null;

  @IsOptional() @IsInt() @Min(0) @Max(9999)
  sortOrder?: number;

  @IsOptional() @IsBoolean()
  isActive?: boolean;

  /** Sản phẩm liên quan: video hiện ở trang chi tiết các sản phẩm này. */
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_VIDEO_PRODUCTS) @IsUUID('all', { each: true })
  productIds?: string[];

  /** Hiện ở mục video trang chủ (mặc định có). */
  @IsOptional() @IsBoolean()
  showOnHome?: boolean;
}

export class UpdateVideoDto {
  @IsOptional() @Transform(trim) @IsString() @Length(1, 100)
  title?: string;

  @IsOptional() @Transform(trim) @IsVideoUrl()
  videoUrl?: string;

  @IsOptional() @IsImageRef()
  thumbnailUrl?: string | null;

  @IsOptional() @IsInt() @Min(0) @Max(9999)
  sortOrder?: number;

  @IsOptional() @IsBoolean()
  isActive?: boolean;

  /** Gửi đủ danh sách sản phẩm liên quan (thay toàn bộ, [] là bỏ hết). */
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_VIDEO_PRODUCTS) @IsUUID('all', { each: true })
  productIds?: string[];

  @IsOptional() @IsBoolean()
  showOnHome?: boolean;
}
