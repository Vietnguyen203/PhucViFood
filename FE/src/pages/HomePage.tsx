import { useRef, useState } from "react";
import { BrandStorySection } from "../components/BrandStorySection";
import { CreatorSection } from "../components/CreatorSection";
import { SectionHeading } from "../components/SectionHeading";
import { ShortcutCircles } from "../components/ShortcutCircles";
import { TrustStrip } from "../components/TrustStrip";
import { HomeBanner } from "../components/HomeBanner";
import { HomeIntro } from "../components/HomeIntro";
import { HomeSideRails } from "../components/HomeSideRails";
import { VideoSection } from "../components/VideoSection";
import { HomeIcon } from "../components/Icon";
import { CategoryRowsSection, ConsultationSection, FeaturedProductSection, FoodStorySection, GiftComboSection, useCategoryRows } from "../components/HomeSections";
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

/**
 * Sản phẩm theo danh mục (ảnh danh mục + 4 sản phẩm mỗi hàng). Chưa có danh mục nào có sản phẩm, hoặc lỗi tải danh mục,
 * thì dùng lưới sản phẩm chung để khách vẫn xem được hàng.
 */
function CatalogSection() {
  const { data, error } = useCategoryRows();
  if (data === undefined && !error) return <section className="home-products-wrap" id="best-sellers"><div className="home-section"><p className="home-loading">Đang tải sản phẩm...</p></div></section>;
  return data && data.length > 0 ? <CategoryRowsSection rows={data} /> : <ProductsSection />;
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
      <HomeIntro />
      <HomeHeader />
      <main ref={main}>
        {/* Tiêu đề chính cho trình đọc màn hình và Google; trang chủ hiển thị bằng banner nên không cần chữ. */}
        <h1 className="sr-only">Phúc Vị Foods: đặc sản và quà tặng hương vị Việt</h1>
        <HomeBanner />
        <TrustStrip />
        <ShortcutCircles />
        <CreatorSection />
        <VideoSection />
        <FeaturedProductSection />
        <CatalogSection />
        <GiftComboSection />
        <FoodStorySection />
        <BrandStoryBlock />
        <ConsultationSection />
      </main>
      <HomeSideRails startSelector=".home-banner" endSelector="#brand-story" />
      <HomeFooter />
    </div>
  );
}
