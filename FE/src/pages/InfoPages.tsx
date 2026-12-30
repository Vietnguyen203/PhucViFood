import { useMemo } from "react";
import { Link, useParams } from "react-router";
import { RichText } from "../components/RichText";
import { HomeFooter } from "../components/SiteFooter";
import { HomeHeader } from "../components/SiteHeader";
import { DEFAULT_INFO_PAGES, fetchInfoPage, infoDescription, isInfoSlug, parseRichText } from "../lib/infoPages";
import { useDocumentTitle } from "../lib/pageTitle";
import { usePageMeta } from "../lib/seo";
import { useAsync } from "../lib/useAsync";
import "../home.css";

/**
 * Trang thông tin /info/{slug} (Giới thiệu, Liên hệ, chính sách...). Nội dung admin sửa ở "Chính sách & giới thiệu";
 * chưa sửa, hoặc không tải được, thì hiện nội dung mặc định để khách vẫn đọc được.
 */
export function InfoPage() {
  const { page = "" } = useParams();
  const slug = isInfoSlug(page) ? page : null;
  const state = useAsync(async (signal) => (slug ? fetchInfoPage(slug, signal) : null), [slug]);
  const info = slug ? state.data ?? (state.error ? DEFAULT_INFO_PAGES[slug] : null) : null;
  const blocks = useMemo(() => (info ? parseRichText(info.body) : []), [info]);
  usePageMeta({ title: info?.title, description: info ? infoDescription(info.body) : null });
  if (!slug) return <NotFoundPage />;
  return (
    <div className="home-page">
      <HomeHeader />
      <main className="shop-page shop-info">
        {info ? (
          <>
            <nav className="shop-crumbs" aria-label="Đường dẫn"><Link to="/">Trang chủ</Link> / <span>{info.title}</span></nav>
            <h1 className="shop-title">{info.title}</h1>
            <div className="shop-card shop-info-body"><RichText blocks={blocks} /></div>
          </>
        ) : <p className="home-loading">Đang tải...</p>}
      </main>
      <HomeFooter />
    </div>
  );
}

export function NotFoundPage() {
  useDocumentTitle("Không tìm thấy trang");
  return (
    <div className="home-page">
      <HomeHeader />
      <main className="shop-page">
        <div className="shop-card shop-empty-page">
          <h1 className="shop-title">Không tìm thấy trang</h1>
          <p>Đường dẫn bạn mở không tồn tại hoặc đã được chuyển đi.</p>
          <Link className="shop-btn primary" to="/">Về trang chủ</Link>
        </div>
      </main>
      <HomeFooter />
    </div>
  );
}

export default InfoPage;
