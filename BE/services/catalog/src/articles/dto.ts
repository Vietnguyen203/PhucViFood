import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, Length } from 'class-validator';
import { IsImageRef, IsSlug, trim, trimLower } from '../common/validators';

export class CreateArticleDto {
  @Transform(trim) @IsString() @Length(1, 200)
  title!: string;

  /** Bỏ trống thì tự sinh từ tiêu đề (không dấu). */
  @IsOptional() @Transform(trimLower) @IsString() @IsSlug()
  slug?: string;

  /** Chuyên mục hiển thị trên thẻ bài (vd Bí quyết vào bếp). */
  @Transform(trim) @IsString() @Length(1, 60)
  category!: string;

  /** Đoạn mô tả ngắn ở danh sách bài. */
  @Transform(trim) @IsString() @Length(1, 300)
  excerpt!: string;

  @IsImageRef()
  coverImageUrl!: string;

  /** Thân bài viết: đoạn cách nhau bằng dòng trống, dòng "## " là tiêu đề phụ, các dòng "- " liên tiếp là danh sách. */
  @IsString() @Length(1, 20000)
  body!: string;

  /** Bật = khách thấy; ngày đăng được đặt lần đầu bật. */
  @IsOptional() @IsBoolean()
  isPublished?: boolean;
}

export class UpdateArticleDto {
  @IsOptional() @Transform(trim) @IsString() @Length(1, 200)
  title?: string;

  @IsOptional() @Transform(trimLower) @IsString() @IsSlug()
  slug?: string;

  @IsOptional() @Transform(trim) @IsString() @Length(1, 60)
  category?: string;

  @IsOptional() @Transform(trim) @IsString() @Length(1, 300)
  excerpt?: string;

  @IsOptional() @IsImageRef()
  coverImageUrl?: string;

  @IsOptional() @IsString() @Length(1, 20000)
  body?: string;

  @IsOptional() @IsBoolean()
  isPublished?: boolean;
}
