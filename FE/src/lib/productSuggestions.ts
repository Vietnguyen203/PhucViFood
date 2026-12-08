import { fetchProducts } from './catalog';
import type { Product } from './types';

/** Số combo tối đa hiện ở cột phải trang sản phẩm. */
export const MAX_COMBOS_SHOWN = 3;

/** Các combo có chứa sản phẩm này (đọc từ comboItems của từng combo), giữ thứ tự API trả. */
export function combosContaining(combos: readonly Product[], productId: string, limit = MAX_COMBOS_SHOWN): Product[] {
  return combos.filter((c) => c.id !== productId && c.isCombo && (c.comboItems ?? []).some((i) => i.productId === productId)).slice(0, limit);
}

/** Gộp nhiều danh sách gợi ý theo thứ tự ưu tiên: bỏ sản phẩm đang xem, bỏ trùng, tối đa `limit`. */
export function mergeSuggestions(lists: readonly (readonly Product[])[], excludeId: string, limit: number): Product[] {
  const seen = new Set([excludeId]);
  const out: Product[] = [];
  for (const list of lists) {
    for (const p of list) {
      if (out.length >= limit) return out;
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      out.push(p);
    }
  }
  return out;
}

export interface Suggestions {
  items: Product[];
  /** true khi tất cả gợi ý cùng danh mục với sản phẩm đang xem (để đặt tiêu đề cho đúng). */
  sameCategory: boolean;
}

/**
 * Gợi ý cho trang sản phẩm: ưu tiên cùng danh mục; thiếu thì bù bằng sản phẩm nổi bật rồi sản phẩm mới.
 * Chỉ gọi thêm API khi danh mục không đủ.
 */
export async function fetchSuggestions(product: Pick<Product, 'id' | 'category'>, limit: number, signal?: AbortSignal): Promise<Suggestions> {
  const same = product.category ? (await fetchProducts({ categoryId: product.category.id, pageSize: limit + 1 }, signal)).items : [];
  const first = mergeSuggestions([same], product.id, limit);
  if (first.length >= limit) return { items: first, sameCategory: true };
  const [featured, latest] = await Promise.all([
    fetchProducts({ featured: true, pageSize: limit + 1 }, signal),
    fetchProducts({ pageSize: limit + 1 }, signal),
  ]);
  const items = mergeSuggestions([same, featured.items, latest.items], product.id, limit);
  return { items, sameCategory: items.length > 0 && items.length === first.length };
}

/** Combo có chứa sản phẩm (không áp cho chính combo). Số combo ít nên lấy một trang rồi lọc ở máy khách. */
export async function fetchCombosContaining(productId: string, signal?: AbortSignal): Promise<Product[]> {
  const { items } = await fetchProducts({ combo: true, pageSize: 100 }, signal);
  return combosContaining(items, productId);
}
