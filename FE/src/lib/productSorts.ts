import type { ProductQuery } from './catalog';

export type ProductSort = NonNullable<ProductQuery['sort']>;

/** Cách sắp xếp danh sách sản phẩm (trang Tất cả sản phẩm, danh mục, tìm kiếm). Khóa nằm trên đường dẫn (?sort=...). */
export const SORT_OPTIONS: Array<{ value: ProductSort; label: string }> = [
  { value: '-createdAt', label: 'Mới nhất' },
  { value: 'price', label: 'Giá thấp → cao' },
  { value: '-price', label: 'Giá cao → thấp' },
  { value: 'name', label: 'Tên A → Z' },
];

export const DEFAULT_SORT: ProductSort = '-createdAt';

/** Đọc cách sắp xếp từ đường dẫn; giá trị lạ hoặc rỗng thì dùng mặc định (mới nhất). */
export function parseSort(raw: string | null | undefined): ProductSort {
  return SORT_OPTIONS.find((s) => s.value === raw)?.value ?? DEFAULT_SORT;
}

/** Ghép bộ lọc mới vào tham số đường dẫn: giá trị rỗng hoặc bằng mặc định thì bỏ khỏi đường dẫn cho gọn. */
export function mergeParams(params: URLSearchParams, next: Record<string, string>, defaults: Record<string, string> = { sort: DEFAULT_SORT }): URLSearchParams {
  const merged = new URLSearchParams(params);
  for (const [k, v] of Object.entries(next)) {
    if (v && v !== defaults[k]) merged.set(k, v);
    else merged.delete(k);
  }
  return merged;
}
