import { foldVietnamese } from '@phucvi/shared-library/utils';

/**
 * Cột search_text của sản phẩm: tên, mã SKU, slug, quy cách, mô tả ghép lại, bỏ dấu, viết thường ("bo" tìm ra "Bò xuyên tiêu").
 * Bản Postgres dùng trigger; MariaDB thì app tự tính mỗi lần tạo hoặc sửa sản phẩm (mọi đường ghi sản phẩm đi qua đây).
 */
export function productSearchText(p: { name: string; sku?: string | null; slug: string; unit?: string | null; description?: string | null }): string {
  return foldVietnamese([p.name, p.sku, p.slug, p.unit, p.description].filter((x): x is string => !!x).join(' '));
}
