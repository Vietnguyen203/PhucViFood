import { useEffect, useMemo, useRef, useState } from "react";
import { ComboContents } from "../components/ComboContents";
import { Link, useNavigate, useParams } from "react-router";
import { PRODUCT_PLACEHOLDER } from "../components/CartDrawer";
import { HomeIcon } from "../components/Icon";
import { ProductCard } from "../components/ProductCard";
import { ProductGallery } from "../components/ProductGallery";
import { HomeFooter } from "../components/SiteFooter";
import { HomeHeader } from "../components/SiteHeader";
import { PLEDGES } from "../components/TrustStrip";
import { useCart } from "../context/CartContext";
import { useWishlist } from "../context/WishlistContext";
import { ApiError, describeError } from "../lib/api";
import { fetchProductBySlug, fetchRelated } from "../lib/catalog";
import { descriptionBlocks } from "../lib/productDescription";
import { productImages } from "../lib/productGallery";
import { productDescription, usePageMeta } from "../lib/seo";
import { formatDiscount, formatVnd } from "../lib/money";
import { safeStorage } from "../lib/storage";
import { canBuy, useStockTracking } from "../lib/stockTracking";
import { trackEvent } from "../lib/tracking";
import { LIVE, useAsync } from "../lib/useAsync";
import "../home.css";

const store = safeStorage();
const MAX_QTY = 99;

export default function ProductPage() {
  const { slug = "" } = useParams();
  const { add } = useCart();
  const wish = useWishlist();
  const navigate = useNavigate();
  const [qty, setQty] = useState(1);
  const tracking = useStockTracking();
  const product = useAsync((signal) => fetchProductBySlug(slug, signal), [slug], LIVE);
  const p = product.data;
  usePageMeta({ title: p?.name, description: p ? productDescription(p) : null, image: p?.imageUrl, type: "product" });
  const related = useAsync(async (signal) => (p ? fetchRelated(p, 4, signal) : []), [p?.id]);

  // Điện thoại: khi khối mua (số lượng, nút) cuộn khỏi màn hình thì hiện thanh mua dính đáy.
  const buyRef = useRef<HTMLDivElement>(null);
  const [buyInView, setBuyInView] = useState(true);
  const buyable = !!p && canBuy(p.inStock, tracking);
  useEffect(() => {
    const el = buyRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setBuyInView(e.isIntersecting), { rootMargin: "-70px 0px -40px 0px" }); // lề trên: phần bị đầu trang dính che
    io.observe(el);
    return () => io.disconnect();
  }, [buyable, p?.id]);

  // Đổi sản phẩm thì về số lượng 1 và lên đầu trang.
  useEffect(() => { setQty(1); window.scrollTo({ top: 0 }); }, [slug]);

  // Ghi nhận lượt xem cho CTV (nếu khách vào qua link CTV): một lần mỗi sản phẩm mỗi lần mở trang.
  const viewed = useRef<string | null>(null);
  useEffect(() => {
    if (!p || viewed.current === p.id) return;
    viewed.current = p.id;
    trackEvent(store, "PRODUCT_VIEW", p.id);
  }, [p]);

  const notFound = product.error instanceof ApiError && product.error.status === 404;
  const discounted = p && p.originalPrice !== null && p.originalPrice > p.price;
  const images = useMemo(() => {
    const list = p ? productImages(p) : [];
    return list.length ? list : [PRODUCT_PLACEHOLDER];
  }, [p]);
  const descBlocks = useMemo(() => (p?.description ? descriptionBlocks(p.description) : []), [p?.description]);

  return (
    <div className="home-page">
      <HomeHeader />
      <main className="shop-page">
        {product.loading && !p && <p className="home-loading">Đang tải sản phẩm...</p>}

        {notFound && (
          <div className="shop-card shop-empty-page">
            <h1 className="shop-title">Không tìm thấy sản phẩm</h1>
            <p>Sản phẩm không tồn tại hoặc đã ngừng bán.</p>
            <Link className="shop-btn primary" to="/#best-sellers">Xem sản phẩm khác</Link>
          </div>
        )}
        {!!product.error && !notFound && (
          <div className="shop-error" role="alert">
            <p>{describeError(product.error)}</p>
            <button className="shop-btn" onClick={product.reload}>Thử lại</button>
          </div>
        )}

        {p && (
          <>
            <nav className="shop-crumbs" aria-label="Đường dẫn">
              <Link to="/">Trang chủ</Link> / {p.category ? <Link to={`/categories/${p.category.slug}`}>{p.category.name}</Link> : <span>Sản phẩm</span>} / <span>{p.name}</span>
            </nav>
            <div className="shop-detail">
              {/* Bộ ảnh (ảnh chính + ảnh phụ) dính khi cuộn (máy tính) để cột thông tin dài không bỏ trống bên trái. */}
              <div className="shop-detail-media">
                <ProductGallery images={images} name={p.name}
                  badge={buyable && p.discountPercent > 0 ? <span className="shop-detail-badge">{formatDiscount(p.discountPercent)}</span> : undefined} />
              </div>
              <div className="shop-detail-info">
                {p.category && <Link className="shop-detail-cat" to={`/categories/${p.category.slug}`}>{p.category.name}</Link>}
                <h1>{p.name}</h1>
                {p.unit && <p className="shop-detail-unit">Quy cách: <b>{p.unit}</b></p>}

                {/* Khối mua: giá, tình trạng, số lượng và nút trong một khung để dễ thấy. */}
                <div className="shop-buy-box">
                  <div className="home-price shop-detail-price">
                    <strong>{formatVnd(p.price)}</strong>
                    {discounted && <del>{formatVnd(p.originalPrice as number)}</del>}
                    {discounted && p.discountPercent > 0 && <span className="shop-save">Tiết kiệm {formatVnd((p.originalPrice as number) - p.price)}</span>}
                  </div>
                  {/* Chỉ báo Còn/Hết hàng khi đang quản lý tồn kho */}
                  {tracking === true && <p className={p.inStock ? "shop-stock ok" : "shop-stock out"}>{p.inStock ? "Còn hàng" : "Hết hàng"}</p>}
                  {buyable && (
                    <div className="shop-buy" ref={buyRef}>
                      <div className="shop-qty" role="group" aria-label="Số lượng">
                        <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1} aria-label="Giảm">−</button>
                        <input
                          inputMode="numeric" aria-label="Số lượng" value={qty}
                          onChange={(e) => { const n = parseInt(e.target.value.replace(/\D/g, ""), 10); setQty(Number.isFinite(n) ? Math.min(MAX_QTY, Math.max(1, n)) : 1); }}
                        />
                        <button type="button" onClick={() => setQty((q) => Math.min(MAX_QTY, q + 1))} disabled={qty >= MAX_QTY} aria-label="Tăng">+</button>
                      </div>
                      <button className="shop-btn" onClick={() => add(p, qty)}><HomeIcon name="cart" size={17} /> Thêm vào giỏ</button>
                      <button className="shop-btn primary" onClick={() => { if (add(p, qty)) navigate("/checkout"); }}>Mua ngay</button>
                    </div>
                  )}
                  <button className={`shop-wish${wish.has(p.id) ? " liked" : ""}`} aria-pressed={wish.has(p.id)} onClick={() => wish.toggle({ productId: p.id, slug: p.slug })}>
                    <HomeIcon name="heart" size={16} /> {wish.has(p.id) ? "Đã lưu yêu thích" : "Lưu vào yêu thích"}
                  </button>
                </div>

                {/* Cam kết giao hàng, thanh toán, đổi trả, hotline (cùng nội dung dải cam kết trang chủ, bấm xem chính sách). */}
                <ul className="shop-pledges" aria-label="Cam kết của Phúc Vị">
                  {PLEDGES.map((pl) => {
                    // Hàng ngang gọn: icon + tiêu đề; chi tiết hiện khi rê chuột (title) và vẫn được trình đọc màn hình đọc.
                    const body = <><HomeIcon name={pl.icon} size={18} /><b>{pl.title}</b><span className="sr-only">: {pl.detail}</span></>;
                    const tip = `${pl.title}: ${pl.detail}`;
                    return <li key={pl.title}>{pl.external ? <a href={pl.to} title={tip}>{body}</a> : <Link to={pl.to} title={tip}>{body}</Link>}</li>;
                  })}
                </ul>

                {p.isCombo && p.comboItems && <ComboContents items={p.comboItems} />}
              </div>
            </div>

            {/* Mô tả tách thành khối riêng, rộng vừa đọc; dòng viết hoa thành tiêu đề, "Nhãn: nội dung" in đậm nhãn. */}
            {descBlocks.length > 0 && (
              <section className="shop-desc" aria-labelledby="product-desc-title">
                <h2 id="product-desc-title">Mô tả sản phẩm</h2>
                <div className="shop-desc-body">
                  {descBlocks.map((b, i) => b.kind === "heading"
                    ? <h3 key={i}>{b.text}</h3>
                    : <p key={i}>{b.lines.map((l, j) => <span key={j}>{l.label && <b>{l.label}: </b>}{l.text}</span>)}</p>)}
                </div>
              </section>
            )}
            <p className="shop-small shop-detail-note">Giá và phí giao hàng chính thức được tính lại khi đặt hàng. Số lượng còn lại được kiểm tra lúc đặt.</p>

            {related.data && related.data.length > 0 && (
              <section className="shop-related">
                <h2>Sản phẩm cùng danh mục</h2>
                <div className="home-product-grid">{related.data.map((r) => <ProductCard product={r} key={r.id} />)}</div>
              </section>
            )}
            {buyable && (
              <>
                {/* Thanh mua dính đáy (chỉ điện thoại, xem shop.css): cùng số lượng với khối mua phía trên. */}
                <div className="shop-buybar-space" aria-hidden="true" />
                <div className={`shop-buybar${buyInView ? "" : " is-shown"}`} inert={buyInView} aria-label="Mua nhanh" role="region">
                  <div className="shop-buybar-price">
                    <strong>{formatVnd(p.price * qty)}</strong>
                    <small>{qty > 1 ? `${qty} × ${formatVnd(p.price)}` : p.unit ?? "Giá bán"}</small>
                  </div>
                  <button className="shop-btn" onClick={() => add(p, qty)}>Thêm vào giỏ</button>
                  <button className="shop-btn primary" onClick={() => { if (add(p, qty)) navigate("/checkout"); }}>Mua ngay</button>
                </div>
              </>
            )}
          </>
        )}
      </main>
      <HomeFooter />
    </div>
  );
}
