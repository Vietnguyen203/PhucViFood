import { Link, useParams } from "react-router";
import { HomeFooter } from "../components/SiteFooter";
import { HomeHeader } from "../components/SiteHeader";
import { HomeIcon } from "../components/Icon";
import { ApiError } from "../lib/api";
import { fetchArticle, fetchArticles, formatArticleDate, parseBody } from "../lib/news";
import { usePageMeta } from "../lib/seo";
import { LIVE, useAsync } from "../lib/useAsync";
import { NotFoundPage } from "./InfoPages";
import "../home.css";

function Message({ children }: { children: string }) {
  return (
    <div className="home-page">
      <HomeHeader />
      <main className="shop-page"><p className="shop-muted">{children}</p></main>
      <HomeFooter />
    </div>
  );
}

/** Danh sách bài viết: /news */
export function NewsListPage() {
  usePageMeta({ title: "Tin tức", description: "Chuyện ẩm thực, bí quyết vào bếp và cẩm nang chọn đặc sản từ Phúc Vị Foods." });
  const { data, loading, error } = useAsync((signal) => fetchArticles(signal), [], LIVE);
  return (
    <div className="home-page">
      <HomeHeader />
      <main className="shop-page">
        <h1 className="shop-title">Tin tức & câu chuyện món ngon</h1>
        {loading && !data && <p className="shop-muted">Đang tải bài viết...</p>}
        {error != null && !data && <p className="shop-muted">Không tải được bài viết, vui lòng thử lại sau.</p>}
        {data && data.length === 0 && <p className="shop-muted">Chưa có bài viết nào.</p>}
        <div className="home-article-grid">
          {data?.map((a) => (
            <article className="home-article-card" key={a.slug}>
              <Link to={`/news/${a.slug}`} className="home-article-image">
                <img src={a.coverImageUrl} alt={a.title} />
                <span>Đọc bài viết</span>
              </Link>
              <div className="home-article-meta"><span>{a.category}</span><i /><time>{formatArticleDate(a.publishedAt)}</time></div>
              <h3>{a.title}</h3>
              <p>{a.excerpt}</p>
              <Link to={`/news/${a.slug}`}>Xem chi tiết <HomeIcon name="arrow" size={15} /></Link>
            </article>
          ))}
        </div>
      </main>
      <HomeFooter />
    </div>
  );
}

/** Chi tiết bài viết: /news/:slug */
export function NewsDetailPage() {
  const { slug = "" } = useParams();
  const { data, loading, error } = useAsync((signal) => fetchArticle(slug, signal), [slug], LIVE);
  const { data: all } = useAsync((signal) => fetchArticles(signal, 6), [], LIVE);
  // Đang chuyển từ bài này sang bài khác thì không hiện nội dung bài cũ.
  const article = data?.slug === slug ? data : undefined;
  usePageMeta({ title: article?.title, description: article?.excerpt, image: article?.coverImageUrl, type: "article" });
  if (!article) {
    if (loading) return <Message>Đang tải bài viết...</Message>;
    if (error instanceof ApiError && error.status === 404) return <NotFoundPage />;
    return <Message>Không tải được bài viết, vui lòng thử lại sau.</Message>;
  }
  const others = (all ?? []).filter((a) => a.slug !== article.slug).slice(0, 5);
  return (
    <div className="home-page">
      <HomeHeader />
      <main className="shop-page shop-article">
        <p className="shop-muted"><Link to="/">Trang chủ</Link> / <Link to="/news">Tin tức</Link> / <span>{article.title}</span></p>
        <div className="home-article-meta"><span>{article.category}</span><i /><time>{formatArticleDate(article.publishedAt)}</time></div>
        <h1 className="shop-title">{article.title}</h1>
        <img className="shop-article-cover" src={article.coverImageUrl} alt={article.title} />
        <div className="shop-article-body">
          {parseBody(article.body).map((b, i) =>
            b.type === "h2" ? <h2 key={i}>{b.text}</h2>
            : b.type === "ul" ? <ul key={i}>{b.items.map((t, j) => <li key={j}>{t}</li>)}</ul>
            : <p key={i}>{b.text}</p>,
          )}
        </div>
        <div className="shop-article-cta">
          <Link className="shop-btn primary" to="/#best-sellers">Xem sản phẩm của Phúc Vị</Link>
        </div>
        {others.length > 0 && (
          <>
            <h2 className="shop-article-more">Bài viết khác</h2>
            <ul className="shop-article-list">
              {others.map((a) => <li key={a.slug}><Link to={`/news/${a.slug}`}>{a.title}</Link> <span className="shop-muted">· {formatArticleDate(a.publishedAt)}</span></li>)}
            </ul>
          </>
        )}
      </main>
      <HomeFooter />
    </div>
  );
}
