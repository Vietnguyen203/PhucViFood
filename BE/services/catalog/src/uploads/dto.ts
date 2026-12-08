import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';
import { IMAGE_URL_MAX, trim } from '../common/validators';

/** Link ảnh ngoài cần tải về hệ thống. */
export class ImportImageDto {
  @Transform(trim) @IsString() @Length(1, IMAGE_URL_MAX)
  url!: string;
}
