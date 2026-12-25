import { useParams } from "react-router";
import { LandingBlocks } from "../components/LandingBlocks";
import { HomeFooter } from "../components/SiteFooter";
import { HomeHeader } from "../components/SiteHeader";
import { ApiError } from "../lib/api";
import { fetchLandingPage, toBackground } from "../lib/landing";
import { usePageMeta } from "../lib/seo";
import { LIVE, useAsync } from "../lib/useAsync";
import { NotFoundPage } from "./InfoPages";
import "../home.css";

/** Landing page admin ghép từ khối (trang chiến dịch Tết, Noel...): /landing/:slug */
export default function LandingPage() {
  const { slug = "" } = useParams();
  const { data, loading, error, reload } = useAsync((signal) => fetchLandingPage(slug, signal), [slug], LIVE);
  // Đang chuyển từ trang này sang trang khác thì không hiện nội dung trang cũ.
  const page = data?.slug === slug ? data : undefined;
  usePageMeta({ title: page?.title, description: page?.seoDescription ?? undefined, image: page?.coverImageUrl ?? undefined });
  if (!page && !loading && error instanceof ApiError && error.status === 404) return <NotFoundPage />;
  return (
    <div className="home-page">
      <HomeHeader />
      <main>
        {page ? <LandingBlocks title={page.title} theme={page.theme} blocks={page.blocks} background={toBackground(page.backgroundImageUrl, page.backgroundOpacity)} />
          : loading ? <div className="lp-page"><p className="lp-empty" role="status">Đang tải trang...</p></div>
          : (
            <div className="lp-page lp-empty" role="alert">
              <p>Không tải được trang, vui lòng thử lại.</p>
              <button type="button" className="shop-btn" onClick={reload}>Thử lại</button>
            </div>
          )}
      </main>
      <HomeFooter theme={page?.theme} />
    </div>
  );
}
