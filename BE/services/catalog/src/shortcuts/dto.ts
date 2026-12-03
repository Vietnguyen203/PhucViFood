import { Transform } from 'class-transformer';
import { ShortcutDeviceCodec } from '@phucvi/shared-library/contracts';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import { IsBannerLink, IsImageRef, trim } from '../common/validators';

export class CreateShortcutDto {
  @Transform(trim) @IsString() @Length(1, 40)
  title!: string;

  @IsImageRef()
  imageUrl!: string;

  /** Bộ ô: DESKTOP (máy tính, mặc định) hoặc MOBILE (điện thoại). */
  @IsOptional() @IsIn(ShortcutDeviceCodec.names as string[])
  device?: 'DESKTOP' | 'MOBILE';

  /** Trang đích khi bấm (bài viết, danh mục, link ngoài); bỏ trống thì ô chỉ để xem. */
  @IsOptional() @IsBannerLink()
  linkUrl?: string | null;

  @IsOptional() @IsInt() @Min(0) @Max(9999)
  sortOrder?: number;

  @IsOptional() @IsBoolean()
  isActive?: boolean;
}

export class UpdateShortcutDto {
  @IsOptional() @Transform(trim) @IsString() @Length(1, 40)
  title?: string;

  @IsOptional() @IsImageRef()
  imageUrl?: string;

  @IsOptional() @IsIn(ShortcutDeviceCodec.names as string[])
  device?: 'DESKTOP' | 'MOBILE';

  @IsOptional() @IsBannerLink()
  linkUrl?: string | null;

  @IsOptional() @IsInt() @Min(0) @Max(9999)
  sortOrder?: number;

  @IsOptional() @IsBoolean()
  isActive?: boolean;
}
