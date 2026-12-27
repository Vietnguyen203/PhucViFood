import { useLayoutEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { ProductCard } from "../components/ProductCard";
import { HomeFooter } from "../components/SiteFooter";
import { SelectMenu } from "../components/SelectMenu";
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
/** Combo ít nên tải một lần (giới hạn trang của API công khai là 100). */
const COMBO_LIMIT = 100;
const PRICE_OPTIONS = [{ value: "", label: "Tất cả" }, ...PRICE_RANGES.map((r) => ({ value: r.key, label: r.label }))];

/**
 * Tất cả sản phẩm đang bán, combo / set quà tách thành khối riêng phía trên: /products?category={slug}&gia={khoảng giá}&sort={cách sắp xếp}.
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
  const base = { categoryId: categoryId || undefined, sort, minPrice: range?.min, maxPrice: range?.max };
  // Sản phẩm lẻ (bỏ combo), tải từng trang khi bấm "Xem thêm".
  const { data, loading, error, reload } = useAsync(
    async (signal) => {
      if (waitCategory) return null;
      const items: Product[] = [];
      let last: ProductPage | undefined;
      for (let page = 1; page <= pages; page++) {
        last = await fetchProducts({ ...base, combo: false, page, pageSize: PAGE_SIZE }, signal);
        items.push(...last.items);
      }
      return { items, pagination: last!.pagination };
    },
    [categoryId, sort, pages, priceKey, waitCategory],
    LIVE,
  );
  // Combo / set quà: khối riêng phía trên, cùng bộ lọc; số combo ít nên tải một lần.
  const combos = useAsync(
    async (signal) => (waitCategory ? null : (await fetchProducts({ ...base, combo: true, pageSize: COMBO_LIMIT }, signal)).items),
    [categoryId, sort, priceKey, waitCategory],
    LIVE,
  );
  const hasMore = data ? data.pagination.page < data.pagination.totalPages : false;
  const filtered = !!categoryId || !!priceKey;
  const comboCount = combos.data?.length ?? 0;
  const bothEmpty = !!data && data.items.length === 0 && !!combos.data && comboCount === 0;

  // Transitions.dev "Tabs sliding": nền của thẻ đang chọn trượt tới thẻ mới (đo vị trí thẻ trong hàng; hàng cuộn ngang thì nền cuộn theo).
  const chips = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = chips.current;
    const on = row?.querySelector<HTMLElement>('.shop-chip[aria-pressed="true"]');
    if (!row || !on) return;
    const place = () => row.style.cssText = `--pill-x:${on.offsetLeft}px;--pill-y:${on.offsetTop}px;--pill-w:${on.offsetWidth}px;--pill-h:${on.offsetHeight}px`;
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [categoryId, categories.data]);

  return (
    <div className="home-page">
      <HomeHeader />
      <main className="shop-page shop-all">
        <nav className="shop-crumbs" aria-label="Đường dẫn">
          <Link to="/">Trang chủ</Link> / {category ? <><Link to="/products">Sản phẩm</Link> / <span>{category.name}</span></> : <span>Sản phẩm</span>}
        </nav>
        <h1 className="shop-title">{category ? category.name : "Tất cả sản phẩm"}</h1>

        {/* Danh mục: thẻ chọn cuộn ngang trên điện thoại. */}
        {(categories.data?.length ?? 0) > 0 && (
          <div className="shop-chips t-tabs" role="group" aria-label="Lọc theo danh mục" ref={chips}>
            <span className="t-tabs-pill" aria-hidden="true" />
            <button type="button" className="shop-chip" aria-pressed={!categoryId} onClick={() => setFilter({ category: "" })}>Tất cả</button>
            {categories.data!.map((c) => (
              <button type="button" key={c.id} className="shop-chip" aria-pressed={c.id === categoryId} onClick={() => setFilter({ category: c.slug })}>{c.name}</button>
            ))}
          </div>
        )}

        <div className="shop-search-bar shop-all-bar">
          <span className="shop-muted" aria-live="polite">
            {data && combos.data ? `${data.pagination.total} sản phẩm${comboCount ? `, ${comboCount} combo` : ""}` : ""}
          </span>
          <SelectMenu label="Sắp xếp" value={sort} options={SORT_OPTIONS} onChange={(v) => setFilter({ sort: v })} />
          <SelectMenu label="Giá" value={priceKey} options={PRICE_OPTIONS} onChange={(v) => setFilter({ gia: v })} />
        </div>

        {bothEmpty && (
          <div className="shop-card shop-empty-page">
            <p>{filtered ? "Không có sản phẩm nào khớp bộ lọc này." : "Cửa hàng chưa có sản phẩm đang bán."}</p>
            {filtered && <button type="button" className="shop-btn primary" onClick={() => setFilter({ category: "", gia: "" })}>Bỏ bộ lọc</button>}
          </div>
        )}

        {/* Khối Set quà & combo: chỉ hiện khi có combo khớp bộ lọc. */}
        {!!combos.error && (
          <div className="shop-error" role="alert"><p>Không tải được combo: {describeError(combos.error)}</p><button className="shop-btn" onClick={combos.reload}>Thử lại</button></div>
        )}
        {comboCount > 0 && (
          <section className="shop-all-section" aria-labelledby="all-combos">
            <h2 className="shop-all-heading" id="all-combos">Set quà & combo <span>{comboCount}</span></h2>
            <div className="home-product-grid shop-all-grid">{combos.data!.map((p) => <ProductCard product={p} key={p.id} />)}</div>
          </section>
        )}

        <section className="shop-all-section" aria-labelledby="all-products">
          {comboCount > 0 && data && data.items.length > 0 && (
            <h2 className="shop-all-heading" id="all-products">Sản phẩm <span>{data.pagination.total}</span></h2>
          )}
          {!!error && (
            <div className="shop-error" role="alert"><p>{describeError(error)}</p><button className="shop-btn" onClick={reload}>Thử lại</button></div>
          )}
          {(loading || waitCategory) && !data && <p className="home-loading">Đang tải sản phẩm...</p>}
          {data && data.items.length > 0 && <div className="home-product-grid shop-all-grid">{data.items.map((p) => <ProductCard product={p} key={p.id} />)}</div>}
          {hasMore && (
            <button className="home-more-link" onClick={() => setPages((n) => n + 1)} disabled={loading}>{loading ? "Đang tải..." : "Xem thêm sản phẩm"}</button>
          )}
        </section>
      </main>
      <HomeFooter />
    </div>
  );
}
