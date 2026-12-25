import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min, ValidateIf, ValidateNested } from 'class-validator';
import { IsImageRef, IsSlug, IsVideoUrl, trim, trimLower } from '../common/validators';
import { MAX_QUANTITY_DISCOUNTS } from './quantity-discounts';
import { MAX_OPTION_GROUPS, MAX_OPTION_VALUES, MAX_VARIANTS } from './variants';

const SKU_RE = /^[A-Za-z0-9._-]{1,50}$/;
const MAX_PRICE = 1_000_000_000; // 1 tỷ VND cho một sản phẩm là đủ rộng và an toàn trong JSON
/** Một món trong combo. */
export class ComboItemDto {
  @IsUUID()
  productId!: string;

  @IsInt() @Min(1) @Max(99)
  quantity!: number;
}

/** Một bậc giảm theo số lượng: mua từ minQuantity (gộp mọi phân loại) thì mỗi món giảm percent%. */
export class QuantityDiscountDto {
  @IsInt() @Min(2) @Max(999)
  minQuantity!: number;

  @IsInt() @Min(1) @Max(90)
  percent!: number;
}

/** Một giá trị trong nhóm lựa chọn, vd "Tím", kèm ảnh riêng (tùy chọn). */
export class OptionValueDto {
  @Transform(trim) @IsString() @Length(1, 50)
  name!: string;

  @IsOptional() @ValidateIf((_, v) => v !== null) @IsImageRef()
  imageUrl?: string | null;
}

/** Một nhóm lựa chọn, vd "Màu sắc" với các giá trị Đỏ, Tím... */
export class OptionGroupDto {
  @Transform(trim) @IsString() @Length(1, 50)
  name!: string;

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(MAX_OPTION_VALUES) @ValidateNested({ each: true }) @Type(() => OptionValueDto)
  values!: OptionValueDto[];
}

/** Một tổ hợp lựa chọn với giá riêng. Gửi kèm id của tổ hợp cũ để giữ nguyên mã (giỏ hàng của khách vẫn dùng được). */
export class VariantDto {
  @IsOptional() @IsUUID()
  id?: string;

  /** Giá trị chọn ở từng nhóm, đúng thứ tự nhóm. */
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(MAX_OPTION_GROUPS) @IsString({ each: true }) @Length(1, 50, { each: true })
  optionValues!: string[];

  @IsInt() @Min(0) @Max(MAX_PRICE)
  price!: number;

  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() @Min(0) @Max(MAX_PRICE)
  originalPrice?: number | null;

  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @Transform(trim) @IsString() @Matches(SKU_RE, { message: 'SKU gồm 1-50 ký tự chữ, số, . _ -' })
  sku?: string | null;
}

const MAX_COMBO_ITEMS = 20;
/** Số ảnh phụ tối đa (khớp CHECK trong database). */
export const MAX_GALLERY_IMAGES = 8;
/** Số video tối đa của một sản phẩm (khớp CHECK trong DB). */
export const MAX_PRODUCT_VIDEOS = 8;

export class CreateProductDto {
  /** Tùy chọn: không gửi hoặc null nghĩa là sản phẩm không thuộc danh mục nào. */
  @IsOptional() @IsUUID()
  categoryId?: string | null;

  /** Hiển thị tại landing page nào (set quà tạo từ landing page): chỉ bán khi landing page đó đang bật. null/không gửi = cửa hàng chung. */
  @IsOptional() @IsUUID()
  landingPageId?: string | null;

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

  /** Giảm theo số lượng (tối đa 5 bậc). Gửi là thay toàn bộ, mảng rỗng = bỏ; không gửi thì giữ nguyên. */
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_QUANTITY_DISCOUNTS) @ValidateNested({ each: true }) @Type(() => QuantityDiscountDto)
  quantityDiscounts?: QuantityDiscountDto[];

  /** Combo / set quà: comboItems không bắt buộc (để trống món được). Tắt thì danh sách món bị xóa. */
  @IsOptional() @IsBoolean()
  isCombo?: boolean;

  /** Món trong combo, theo thứ tự hiển thị. Gửi danh sách là thay toàn bộ; không gửi thì giữ nguyên. */
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_COMBO_ITEMS) @ValidateNested({ each: true }) @Type(() => ComboItemDto)
  comboItems?: ComboItemDto[];

  /** Nhóm lựa chọn (màu, cỡ...). Gửi là thay toàn bộ và phải gửi kèm variants; không gửi thì giữ nguyên. Mảng rỗng = bỏ lựa chọn. */
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_OPTION_GROUPS) @ValidateNested({ each: true }) @Type(() => OptionGroupDto)
  options?: OptionGroupDto[];

  /** Các tổ hợp lựa chọn có bán, mỗi tổ hợp một giá. Gửi cùng options. */
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_VARIANTS) @ValidateNested({ each: true }) @Type(() => VariantDto)
  variants?: VariantDto[];
}

/** Không có stockQuantity: tồn kho chỉ đổi qua sổ cái (điều chỉnh, giữ hàng, trả hàng). */
export class UpdateProductDto {
  /** null để bỏ sản phẩm khỏi danh mục; không gửi thì giữ nguyên. */
  @IsOptional() @IsUUID()
  categoryId?: string | null;

  /** Hiển thị tại landing page nào (set quà tạo từ landing page): chỉ bán khi landing page đó đang bật. null = đưa về cửa hàng chung; không gửi thì giữ nguyên. */
  @IsOptional() @IsUUID()
  landingPageId?: string | null;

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

  /** Giảm theo số lượng (tối đa 5 bậc). Gửi là thay toàn bộ, mảng rỗng = bỏ; không gửi thì giữ nguyên. */
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_QUANTITY_DISCOUNTS) @ValidateNested({ each: true }) @Type(() => QuantityDiscountDto)
  quantityDiscounts?: QuantityDiscountDto[];

  /** Combo / set quà: comboItems không bắt buộc (để trống món được). Tắt thì danh sách món bị xóa. */
  @IsOptional() @IsBoolean()
  isCombo?: boolean;

  /** Món trong combo, theo thứ tự hiển thị. Gửi danh sách là thay toàn bộ; không gửi thì giữ nguyên. */
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_COMBO_ITEMS) @ValidateNested({ each: true }) @Type(() => ComboItemDto)
  comboItems?: ComboItemDto[];

  /** Nhóm lựa chọn (màu, cỡ...). Gửi là thay toàn bộ và phải gửi kèm variants; không gửi thì giữ nguyên. Mảng rỗng = bỏ lựa chọn. */
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_OPTION_GROUPS) @ValidateNested({ each: true }) @Type(() => OptionGroupDto)
  options?: OptionGroupDto[];

  /** Các tổ hợp lựa chọn có bán, mỗi tổ hợp một giá. Gửi cùng options. */
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_VARIANTS) @ValidateNested({ each: true }) @Type(() => VariantDto)
  variants?: VariantDto[];
}
