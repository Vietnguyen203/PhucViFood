import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { ProductCard } from "../components/ProductCard";
import { HomeFooter } from "../components/SiteFooter";
import { HomeHeader } from "../components/SiteHeader";
import { describeError } from "../lib/api";
import { fetchCategories, fetchProducts, type ProductPage } from "../lib/catalog";
import { findPriceRange, PRICE_RANGES } from "../lib/priceRange";
import { mergeParams, parseSort, SORT_OPTIONS } from "../lib/productSorts";
import { usePageMeta } from "../lib/seo";
import type { Product } from "../lib/types";
import { LIVE, useAsync } from "../lib/useAsync";
import "../home.css";

const PAGE_SIZE = 12;
/** Nút sắp xếp: mới nhất, giá thấp → cao, giá cao → thấp. */
const QUICK_SORTS = SORT_OPTIONS.slice(0, 3);

/**
 * Tất cả sản phẩm đang bán: /products?category={slug}&gia={khoảng giá}&sort={cách sắp xếp}.
 * Lọc theo danh mục (thẻ chọn), khoảng giá; sắp xếp mới nhất, giá thấp → cao, cao → thấp. Bộ lọc nằm trên đường dẫn
 * nên chia sẻ và tải lại được. Thêm giỏ, yêu thích ngay trên thẻ sản phẩm.
 */
export default function ProductsPage() {
  const [params, setParams] = useSearchParams();
  const sort = parseSort(params.get("sort"));
  const range = findPriceRange(params.get("gia"));
  const priceKey = range?.key ?? "";
  const catSlug = params.get("category") ?? "";
  const setFilter = (next: Record<string, string>) => setParams(mergeParams(params, next), { replace: true });

  const categories = useAsync((signal) => fetchCategories(signal), [], LIVE);
  const category = categories.data?.find((c) => c.slug === catSlug) ?? null;
  // Danh mục trên đường dẫn không còn (đã tắt, đổi tên): coi như xem tất cả.
  const categoryId = category?.id ?? "";
  usePageMeta({ title: category ? `${category.name} - Tất cả sản phẩm` : "Tất cả sản phẩm", description: "Toàn bộ đặc sản Phúc Vị Foods đang bán, lọc theo danh mục và giá, giao tận nhà." });

  const [pages, setPages] = useState(1);
  const filterKey = `${categoryId}|${sort}|${priceKey}`;
  const [lastKey, setLastKey] = useState(filterKey);
  // Đổi bộ lọc thì về trang đầu.
  if (lastKey !== filterKey) { setLastKey(filterKey); setPages(1); }

  // Chờ biết danh mục (nếu đường dẫn có) để không tải nhầm toàn bộ rồi mới lọc.
  const waitCategory = !!catSlug && categories.loading && !categories.data;
  const { data, loading, error, reload } = useAsync(
    async (signal) => {
      if (waitCategory) return null;
      const items: Product[] = [];
      let last: ProductPage | undefined;
      for (let page = 1; page <= pages; page++) {
        last = await fetchProducts({ categoryId: categoryId || undefined, sort, page, pageSize: PAGE_SIZE, minPrice: range?.min, maxPrice: range?.max }, signal);
        items.push(...last.items);
      }
      return { items, pagination: last!.pagination };
    },
    [categoryId, sort, pages, priceKey, waitCategory],
    LIVE,
  );
  const hasMore = data ? data.pagination.page < data.pagination.totalPages : false;
  const filtered = !!categoryId || !!priceKey;

  return (
    <div className="home-page">
      <HomeHeader />
      <main className="shop-page shop-all">
        <nav className="shop-crumbs" aria-label="Đường dẫn">
          <Link to="/">Trang chủ</Link> / {category ? <><Link to="/products">Tất cả sản phẩm</Link> / <span>{category.name}</span></> : <span>Tất cả sản phẩm</span>}
        </nav>
        <h1 className="shop-title">{category ? category.name : "Tất cả sản phẩm"}</h1>

        {/* Danh mục: thẻ chọn cuộn ngang trên điện thoại. */}
        {(categories.data?.length ?? 0) > 0 && (
          <div className="shop-chips" role="group" aria-label="Lọc theo danh mục">
            <button type="button" className="shop-chip" aria-pressed={!categoryId} onClick={() => setFilter({ category: "" })}>Tất cả</button>
            {categories.data!.map((c) => (
              <button type="button" key={c.id} className="shop-chip" aria-pressed={c.id === categoryId} onClick={() => setFilter({ category: c.slug })}>{c.name}</button>
            ))}
          </div>
        )}

        <div className="shop-search-bar shop-all-bar">
          <span className="shop-muted" aria-live="polite">{data ? `${data.pagination.total} sản phẩm` : ""}</span>
          <div className="shop-sort-quick" role="group" aria-label="Sắp xếp">
            {QUICK_SORTS.map((s) => (
              <button type="button" key={s.value} className="shop-chip is-small" aria-pressed={sort === s.value} onClick={() => setFilter({ sort: s.value })}>{s.label}</button>
            ))}
          </div>
          <label>Giá
            <select value={priceKey} onChange={(e) => setFilter({ gia: e.target.value })}>
              <option value="">Tất cả</option>
              {PRICE_RANGES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
            </select>
          </label>
        </div>

        {!!error && (
          <div className="shop-error" role="alert"><p>{describeError(error)}</p><button className="shop-btn" onClick={reload}>Thử lại</button></div>
        )}
        {(loading || waitCategory) && !data && <p className="home-loading">Đang tải sản phẩm...</p>}
        {data && data.items.length === 0 && (
          <div className="shop-card shop-empty-page">
            <p>{filtered ? "Không có sản phẩm nào khớp bộ lọc này." : "Cửa hàng chưa có sản phẩm đang bán."}</p>
            {filtered && <button type="button" className="shop-btn primary" onClick={() => setFilter({ category: "", gia: "" })}>Bỏ bộ lọc</button>}
          </div>
        )}
        {data && data.items.length > 0 && <div className="home-product-grid shop-all-grid">{data.items.map((p) => <ProductCard product={p} key={p.id} />)}</div>}
        {hasMore && (
          <button className="home-more-link" onClick={() => setPages((n) => n + 1)} disabled={loading}>{loading ? "Đang tải..." : "Xem thêm sản phẩm"}</button>
        )}
      </main>
      <HomeFooter />
    </div>
  );
}
