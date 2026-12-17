import { useMemo, useRef } from "react";
import { fetchCategories, fetchProductBySlug, fetchProducts } from "../lib/catalog";
import type { ProductSource } from "../lib/landing";
import type { Category, Product } from "../lib/types";

/** Nguồn sản phẩm cho xem trước landing page, có nhớ tạm: gõ sửa liên tục không gọi lại API cho cùng sản phẩm, cùng danh mục. */
export function useProductSource(): ProductSource {
  const bySlug = useRef(new Map<string, Promise<Product | null>>());
  const byCategory = useRef(new Map<string, Promise<Product[]>>());
  const categories = useRef<Promise<Category[]> | null>(null);
  return useMemo<ProductSource>(() => ({
    bySlug: (slug) => {
      if (!bySlug.current.has(slug)) bySlug.current.set(slug, fetchProductBySlug(slug).catch(() => null));
      return bySlug.current.get(slug)!;
    },
    byCategory: (slug, limit) => {
      const key = `${slug}#${limit}`;
      if (!byCategory.current.has(key)) {
        categories.current ??= fetchCategories().catch(() => []);
        byCategory.current.set(key, categories.current.then(async (cats) => {
          const c = cats.find((x) => x.slug === slug);
          return c ? (await fetchProducts({ categoryId: c.id, pageSize: limit, sort: "-createdAt" })).items : [];
        }).catch(() => []));
      }
      return byCategory.current.get(key)!;
    },
    categories: () => (categories.current ??= fetchCategories().catch(() => [])),
  }), []);
}
