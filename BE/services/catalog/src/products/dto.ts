import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { IsImageRef, IsSlug, IsVideoUrl, trim, trimLower } from '../common/validators';

const MAX_PRICE = 1_000_000_000; // 1 tỷ VND cho một sản phẩm là đủ rộng và an toàn trong JSON
/** Một món trong combo. */
export class ComboItemDto {
  @IsUUID()
  productId!: string;

  @IsInt() @Min(1) @Max(99)
  quantity!: number;
}

const MAX_COMBO_ITEMS = 20;
/** Số ảnh phụ tối đa (khớp CHECK trong database). */
export const MAX_GALLERY_IMAGES = 8;
/** Số video tối đa của một sản phẩm (khớp CHECK trong DB). */
export const MAX_PRODUCT_VIDEOS = 8;
const SKU_RE = /^[A-Za-z0-9._-]{1,50}$/;

export class CreateProductDto {
  /** Tùy chọn: không gửi hoặc null nghĩa là sản phẩm không thuộc danh mục nào. */
  @IsOptional() @IsUUID()
  categoryId?: string | null;

  @Transform(trim) @IsString() @Length(1, 200)
  name!: string;

  /** Bỏ trống thì tự sinh từ tên (không dấu), thêm số nếu trùng. */
  @IsOptional() @Transform(trimLower) @IsString() @IsSlug()
  slug?: string;

  @IsOptional() @Transform(trim) @IsString() @Matches(SKU_RE, { message: 'SKU gồm 1-50 ký tự chữ, số, . _ -' })
  sku?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  description?: string;

  /** Quy cách bán, vd "hộp 500g". */
  @IsOptional() @Transform(trim) @IsString() @MaxLength(50)
  unit?: string;

  /** Giá bán (VND, số nguyên). */
  @IsInt() @Min(0) @Max(MAX_PRICE)
  price!: number;

  /** Giá gốc để hiện giảm giá; phải từ giá bán trở lên. */
  @IsOptional() @IsInt() @Min(0) @Max(MAX_PRICE)
  originalPrice?: number;

  @IsOptional() @IsImageRef()
  imageUrl?: string;

  /** Ảnh phụ theo thứ tự hiển thị (ngoài ảnh chính). Gửi danh sách là thay toàn bộ; không gửi thì giữ nguyên. */
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_GALLERY_IMAGES) @IsImageRef({ each: true })
  galleryUrls?: string[];

  /** Link video về sản phẩm theo thứ tự hiển thị. Gửi danh sách là thay toàn bộ; không gửi thì giữ nguyên. */
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_PRODUCT_VIDEOS) @IsVideoUrl({ each: true })
  videoUrls?: string[];

  /** Tồn đầu kỳ khi tạo. Sau đó chỉ đổi bằng điều chỉnh tồn kho hoặc theo đơn hàng. */
  @IsOptional() @IsInt() @Min(0) @Max(10_000_000)
  stockQuantity?: number;

  @IsOptional() @IsBoolean()
  isVisible?: boolean;

  /** Đưa vào khối "Sản phẩm nổi bật" ở trang chủ. */
  @IsOptional() @IsBoolean()
  isFeatured?: boolean;

  /** Combo / set quà: bật thì phải kèm comboItems (ít nhất 1 món). Tắt thì danh sách món bị xóa. */
  @IsOptional() @IsBoolean()
  isCombo?: boolean;

  /** Món trong combo, theo thứ tự hiển thị. Gửi danh sách là thay toàn bộ; không gửi thì giữ nguyên. */
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_COMBO_ITEMS) @ValidateNested({ each: true }) @Type(() => ComboItemDto)
  comboItems?: ComboItemDto[];
}

/** Không có stockQuantity: tồn kho chỉ đổi qua sổ cái (điều chỉnh, giữ hàng, trả hàng). */
export class UpdateProductDto {
  /** null để bỏ sản phẩm khỏi danh mục; không gửi thì giữ nguyên. */
  @IsOptional() @IsUUID()
  categoryId?: string | null;

  @IsOptional() @Transform(trim) @IsString() @Length(1, 200)
  name?: string;

  @IsOptional() @Transform(trimLower) @IsString() @IsSlug()
  slug?: string;

  @IsOptional() @Transform(trim) @IsString() @Matches(SKU_RE, { message: 'SKU gồm 1-50 ký tự chữ, số, . _ -' })
  sku?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  description?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(50)
  unit?: string;

  @IsOptional() @IsInt() @Min(0) @Max(MAX_PRICE)
  price?: number;

  @IsOptional() @IsInt() @Min(0) @Max(MAX_PRICE)
  originalPrice?: number | null;

  @IsOptional() @IsImageRef()
  imageUrl?: string;

  /** Ảnh phụ theo thứ tự hiển thị (ngoài ảnh chính). Gửi danh sách là thay toàn bộ; không gửi thì giữ nguyên. */
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_GALLERY_IMAGES) @IsImageRef({ each: true })
  galleryUrls?: string[];

  /** Link video về sản phẩm theo thứ tự hiển thị. Gửi danh sách là thay toàn bộ; không gửi thì giữ nguyên. */
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_PRODUCT_VIDEOS) @IsVideoUrl({ each: true })
  videoUrls?: string[];

  @IsOptional() @IsBoolean()
  isVisible?: boolean;

  /** Đưa vào khối "Sản phẩm nổi bật" ở trang chủ. */
  @IsOptional() @IsBoolean()
  isFeatured?: boolean;

  /** Combo / set quà: bật thì phải kèm comboItems (ít nhất 1 món). Tắt thì danh sách món bị xóa. */
  @IsOptional() @IsBoolean()
  isCombo?: boolean;

  /** Món trong combo, theo thứ tự hiển thị. Gửi danh sách là thay toàn bộ; không gửi thì giữ nguyên. */
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_COMBO_ITEMS) @ValidateNested({ each: true }) @Type(() => ComboItemDto)
  comboItems?: ComboItemDto[];
}
