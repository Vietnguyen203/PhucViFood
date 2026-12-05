import { useRef, useState } from "react";
import { Link } from "react-router";
import { BrandStorySection } from "../components/BrandStorySection";
import { CreatorSection } from "../components/CreatorSection";
import { SectionHeading } from "../components/SectionHeading";
import { ShortcutCircles } from "../components/ShortcutCircles";
import { TrustStrip } from "../components/TrustStrip";
import { HomeBanner } from "../components/HomeBanner";
import { HomeSideRails } from "../components/HomeSideRails";
import { VideoSection } from "../components/VideoSection";
import { HomeIcon } from "../components/Icon";
import { useRevealOnScroll } from "../components/useRevealOnScroll";
import { ProductCard } from "../components/ProductCard";
import { HomeFooter } from "../components/SiteFooter";
import { HomeHeader } from "../components/SiteHeader";
import { describeError } from "../lib/api";
import { DEFAULT_BRAND_STORY, fetchBrandStory } from "../lib/brandStory";
import { SITE_DESCRIPTION, usePageMeta } from "../lib/seo";
import { fetchCategories, fetchProducts, type ProductPage } from "../lib/catalog";
import type { Product } from "../lib/types";
import { LIVE, useAsync } from "../lib/useAsync";
import "../home.css";

const PAGE_SIZE = 8;

function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <div className="home-load-error" role="alert">
      <p>{describeError(error, "Không tải được dữ liệu.")}</p>
      <button onClick={onRetry}>Thử lại</button>
    </div>
  );
}

function ProductsSection() {
  const [pages, setPages] = useState(1);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const { data: categories } = useAsync((signal) => fetchCategories(signal), [], LIVE);
  const { data, loading, error, reload } = useAsync(
    async (signal) => {
      const items: Product[] = [];
      let last: ProductPage | undefined;
      for (let page = 1; page <= pages; page++) {
        last = await fetchProducts({ page, pageSize: PAGE_SIZE, categoryId: categoryId ?? undefined }, signal);
        items.push(...last.items);
      }
      return { items, pagination: last!.pagination };
    },
    [pages, categoryId],
    LIVE,
  );
  const hasMore = data ? data.pagination.page < data.pagination.totalPages : false;
  // Chưa có sản phẩm nào (và đang không lọc theo danh mục) thì ẩn cả mục.
  if (!error && !loading && data && data.items.length === 0 && categoryId === null) return null;
  const pick = (id: string | null) => { setCategoryId(id); setPages(1); };
  // Đang lọc một danh mục thì có link sang trang đầy đủ của danh mục đó (lọc giá, sắp xếp).
  const selected = categoryId ? categories?.find((c) => c.id === categoryId) : undefined;

  return (
    <section className="home-products-wrap" id="best-sellers">
      <div className="home-section">
        <SectionHeading
          eyebrow="Đặc sản tuyển chọn"
          title="Sản phẩm của Phúc Vị"
          description="Những đặc sản được Phúc Vị tuyển chọn kỹ lưỡng, sẵn sàng giao đến tận nhà bạn."
          action={selected ? { to: `/categories/${encodeURIComponent(selected.slug)}`, label: `Xem tất cả ${selected.name}` } : undefined}
        />
        {categories && categories.length > 1 && (
          <div className="home-category-tabs" id="categories" role="group" aria-label="Lọc theo danh mục">
            <button className={categoryId === null ? "active" : ""} aria-pressed={categoryId === null} onClick={() => pick(null)}>Tất cả</button>
            {categories.map((c) => (
              <button key={c.id} className={categoryId === c.id ? "active" : ""} aria-pressed={categoryId === c.id} onClick={() => pick(c.id)}>{c.name}</button>
            ))}
          </div>
        )}
        {error ? <LoadError error={error} onRetry={reload} /> : (
          <>
            {loading && !data && <p className="home-loading">Đang tải sản phẩm...</p>}
            {data && data.items.length === 0 && <p className="home-loading">Chưa có sản phẩm trong danh mục này.</p>}
            <div className="home-product-grid">
              {data?.items.map((product) => <ProductCard product={product} key={product.id} />)}
            </div>
            {hasMore && (
              <button className="home-more-link" onClick={() => setPages((n) => n + 1)} disabled={loading}>
                {loading ? "Đang tải..." : "Xem thêm sản phẩm"} <HomeIcon name="arrow" size={16} />
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
}

/** Số sản phẩm nổi bật tối đa ở trang chủ. */
const FEATURED_LIMIT = 8;

/** Sản phẩm nổi bật: những sản phẩm admin tick "nổi bật" (đang bán). Không có sản phẩm nào thì ẩn cả khối. */
function FeaturedSection() {
  const { data, error } = useAsync((signal) => fetchProducts({ featured: true, pageSize: FEATURED_LIMIT }, signal), [], LIVE);
  if (error || !data || data.items.length === 0) return null;
  return (
    <section className="home-products-wrap is-featured" id="featured" aria-labelledby="featured-title">
      <div className="home-section">
        <SectionHeading eyebrow="Phúc Vị gợi ý" title="Sản phẩm nổi bật" id="featured-title" />
        <div className="home-product-grid">
          {data.items.map((product) => <ProductCard product={product} key={product.id} />)}
        </div>
      </div>
    </section>
  );
}

/** Câu chuyện thương hiệu (admin sửa ở /admin/brand-story). Admin tắt thì không hiện; lỗi mạng thì dùng nội dung mặc định. */
function BrandStoryBlock() {
  const { data, error } = useAsync((signal) => fetchBrandStory(signal), [], LIVE);
  const story = data === undefined ? (error ? DEFAULT_BRAND_STORY : null) : data;
  return story ? <BrandStorySection story={story} /> : null;
}

export default function HomePage() {
  usePageMeta({ title: "", description: SITE_DESCRIPTION }, true);
  const main = useRef<HTMLElement>(null);
  useRevealOnScroll(main);
  return (
    <div className="home-page">
      <HomeHeader />
      <main ref={main}>
        <HomeBanner />
        <TrustStrip />
        <ShortcutCircles />
        <CreatorSection />
        <VideoSection />
        <FeaturedSection />
        <ProductsSection />
        <BrandStoryBlock />
      </main>
      <HomeSideRails startSelector=".home-banner" endSelector="#brand-story" />
      <HomeFooter />
    </div>
  );
}
