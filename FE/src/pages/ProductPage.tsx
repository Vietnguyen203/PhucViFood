import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ComboContents } from "../components/ComboContents";
import { OptionPicker } from "../components/OptionPicker";
import { BuyChoiceDialog } from "../components/BuyChoiceDialog";
import { Link, useParams } from "react-router";
import { PRODUCT_PLACEHOLDER } from "../components/CartDrawer";
import { HomeIcon } from "../components/Icon";
import { ZaloLogo } from "../components/ZaloLogo";
import { ZALO } from "../lib/siteLinks";
import { ProductCard } from "../components/ProductCard";
import type { Product } from "../lib/types";
import { ProductGallery } from "../components/ProductGallery";
import { VideoReels } from "../components/VideoSection";
import { fetchVideos, productVideoList, type PublicVideo } from "../lib/video";
import { HomeFooter } from "../components/SiteFooter";
import { HomeHeader } from "../components/SiteHeader";
import { PLEDGES } from "../components/TrustStrip";
import { useCart } from "../context/CartContext";
import { useWishlist } from "../context/WishlistContext";
import { ApiError, describeError } from "../lib/api";
import { fetchProductBySlug } from "../lib/catalog";
import { fetchCombosContaining, fetchSuggestions, MAX_COMBOS_SHOWN } from "../lib/productSuggestions";
import { ProductAside } from "../components/ProductExtras";
import { DescriptionBlocks } from "../components/ProductDescription";
import { HomeSideRails } from "../components/HomeSideRails";
import { descriptionBlocks } from "../lib/productDescription";
import { productImages } from "../lib/productGallery";
import { freeShipHint, pushRecent, readRecent, type RecentProduct } from "../lib/productExtras";
import { productDescription, usePageMeta } from "../lib/seo";
import { formatDiscount, formatVnd } from "../lib/money";
import { discountedPrice, quantityDiscountPercent } from "../lib/quantityDiscount";
import { safeStorage } from "../lib/storage";
import { canBuy, useStockTracking } from "../lib/stockTracking";
import { trackViewItem } from "../lib/analytics";
import { trackEvent } from "../lib/tracking";
import { LIVE, useAsync } from "../lib/useAsync";
import { findVariant, hasOptions, initialSelection, missingGroups, optionImages, priceRange, selectionImage, variantLabel, type Selection } from "../lib/variants";
import "../home.css";

const store = safeStorage();
const MAX_QTY = 99;
/** Chiều cao mô tả khi thu gọn (px), khớp shop.css. */
const DESC_COLLAPSED_PX = 420;
/** Gợi ý: tối đa 3 dòng ở cột phải (khi không có combo) + 4 thẻ ở cuối trang. */
const ASIDE_SUGGESTIONS = 3;
const GRID_SUGGESTIONS = 4;
/** Số sản phẩm đã xem hiện thành thẻ có giá (mỗi cái một lần gọi API, chạy song song). */
const RECENT_CARDS = 4;

export default function ProductPage() {
  const { slug = "" } = useParams();
  const { add, subtotal } = useCart();
  const wish = useWishlist();
  const [qty, setQty] = useState(1);
  const tracking = useStockTracking();
  const product = useAsync((signal) => fetchProductBySlug(slug, signal), [slug], LIVE);
  const p = product.data;
  usePageMeta({ title: p?.name, description: p ? productDescription(p) : null, image: p?.imageUrl, type: "product" });
  // Cột phải: combo có chứa sản phẩm này; không có thì vài gợi ý. Cuối trang: gợi ý còn lại (cùng danh mục trước).
  const combos = useAsync(async (signal) => (p && !p.isCombo ? fetchCombosContaining(p.id, signal) : []), [p?.id]);
  const suggestions = useAsync(async (signal) => (p ? fetchSuggestions(p, ASIDE_SUGGESTIONS + GRID_SUGGESTIONS + MAX_COMBOS_SHOWN, signal) : null), [p?.id]);
  const videoLinks = useAsync((signal) => (p ? fetchVideos(signal, p.id) : Promise.resolve([] as PublicVideo[])), [p?.id], LIVE);
  const videos = p ? productVideoList(p, videoLinks.data ?? []) : [];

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

  // Phân loại (màu, cỡ...): mỗi tổ hợp một giá; ảnh đổi theo giá trị đã chọn.
  const withOptions = !!p && hasOptions(p);
  const [picked, setSelection] = useState<Selection>([]);
  const [pickMissing, setPickMissing] = useState(false);
  // Đổi sản phẩm hoặc admin đổi nhóm phân loại thì chọn lại từ đầu.
  const optionsKey = (p?.options ?? []).map((g) => `${g.name}:${g.values.map((v) => v.name).join(",")}`).join("|");
  // useLayoutEffect: lựa chọn sẵn (nhóm chỉ một giá trị) có trước lần vẽ đầu, giá và ảnh không nháy.
  useLayoutEffect(() => { setSelection(p?.options ? initialSelection(p.options) : []); setPickMissing(false); }, [p?.id, optionsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // Luôn đủ một ô cho mỗi nhóm (null = chưa chọn), kể cả trước khi effect trên chạy.
  const selection: Selection = (p?.options ?? []).map((_, i) => picked[i] ?? null);
  const variant = withOptions ? findVariant(p!.variants!, selection) : null;
  const optionImage = withOptions ? selectionImage(p!.options!, selection) : null;
  const range = withOptions ? priceRange(p!.variants!) : null;
  const unitPrice = variant ? variant.price : p?.price ?? 0;
  const unitOriginal = variant ? variant.originalPrice : withOptions ? null : p?.originalPrice ?? null;
  const unitDiscount = variant ? variant.discountPercent : withOptions ? 0 : p?.discountPercent ?? 0;
  // Có phân loại hoặc mua nhiều giảm: bấm mua thì mở hộp chọn nhỏ (khung mua gọn, không hiện sẵn các lựa chọn).
  const [choosing, setChoosing] = useState(false);
  const needsChoice = withOptions || !!p?.quantityDiscounts?.length;
  const buy = () => { if (needsChoice) setChoosing(true); else addSelected(); };
  /** Thêm vào giỏ; sản phẩm có phân loại mà chưa chọn đủ thì nhắc và đưa khách tới khối chọn. */
  function addSelected(): boolean {
    if (!p) return false;
    if (withOptions && !variant) {
      setPickMissing(true);
      return false;
    }
    return add(p, qty, variant ? { id: variant.id, name: variantLabel(variant.optionValues), price: variant.price, imageUrl: optionImage } : null);
  }

  // Sản phẩm đã xem (lưu ở máy khách): lấy danh sách cũ trước rồi mới ghi sản phẩm này, để hàng "đã xem" không chứa chính nó.
  const [recent, setRecent] = useState<RecentProduct[]>([]);
  useEffect(() => {
    if (!p) return;
    setRecent(readRecent(store).filter((r) => r.id !== p.id));
    pushRecent(store, { id: p.id, slug: p.slug, name: p.name, imageUrl: p.imageUrl });
  }, [p?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Lấy giá hiện tại của vài sản phẩm đã xem (không lưu giá ở máy để khỏi hiện giá cũ); sản phẩm đã ngừng bán thì bỏ.
  const recentKey = recent.slice(0, RECENT_CARDS).map((r) => r.slug).join("|");
  const recentCards = useAsync(async (signal) => {
    const rs = await Promise.allSettled(recent.slice(0, RECENT_CARDS).map((r) => fetchProductBySlug(r.slug, signal)));
    return rs.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  }, [recentKey]);

  // Chia sẻ: dùng bảng chia sẻ của máy nếu có, không thì sao chép link.
  const [shareNote, setShareNote] = useState("");
  async function share() {
    if (!p) return;
    const url = window.location.origin + window.location.pathname;
    try {
      if (navigator.share) { await navigator.share({ title: p.name, url }); return; }
      await navigator.clipboard.writeText(url);
      setShareNote("Đã sao chép link sản phẩm");
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return; // khách đóng bảng chia sẻ
      setShareNote("Không sao chép được, hãy sao chép link trên thanh địa chỉ");
    }
    window.setTimeout(() => setShareNote(""), 2500);
  }

  // Mô tả dài thì thu gọn, có nút Xem thêm.
  const descRef = useRef<HTMLDivElement>(null);
  const [descLong, setDescLong] = useState(false);
  const [descOpen, setDescOpen] = useState(false);
  useEffect(() => {
    setDescOpen(false);
    const el = descRef.current;
    setDescLong(!!el && el.scrollHeight > DESC_COLLAPSED_PX + 120); // chỉ thu khi phần bị ẩn đủ dài
  }, [p?.description]);

  // Ghi nhận lượt xem cho CTV (nếu khách vào qua link CTV): một lần mỗi sản phẩm mỗi lần mở trang.
  const viewed = useRef<string | null>(null);
  useEffect(() => {
    if (!p || viewed.current === p.id) return;
    viewed.current = p.id;
    trackEvent(store, "PRODUCT_VIEW", p.id);
    trackViewItem({ id: p.id, name: p.name, price: p.price, quantity: 1 });
  }, [p]);

  const notFound = product.error instanceof ApiError && product.error.status === 404;
  const discounted = unitOriginal !== null && unitOriginal > unitPrice;
  const images = useMemo(() => {
    // Ảnh sản phẩm trước, sau đó gắn thêm ảnh của từng phân loại (bỏ trùng). Chọn phân loại thì bộ ảnh nhảy tới ảnh đó (focus).
    const list = p ? productImages(p) : [];
    const extra = p?.options?.length ? optionImages(p.options) : [];
    const all = [...new Set([...list, ...extra])];
    return all.length ? all : [PRODUCT_PLACEHOLDER];
  }, [p]);
  const missing = withOptions ? missingGroups(p!.options!, selection) : [];
  const descBlocks = useMemo(() => (p?.description ? descriptionBlocks(p.description) : []), [p?.description]);
  const asideCombos: Product[] = combos.data ?? [];
  // Bỏ các combo đã hiện ở cột phải để lưới cuối trang không lặp lại (lấy dư MAX_COMBOS_SHOWN để bù).
  const comboIds = new Set(asideCombos.map((c) => c.id));
  const allSuggestions = (suggestions.data?.items ?? []).filter((x) => !comboIds.has(x.id));
  const sameCategory = suggestions.data?.sameCategory ?? false;
  // Không có combo (và không phải combo) thì 3 gợi ý đầu lên cột phải, phần còn lại xuống lưới cuối trang (không lặp).
  const asideTakes = combos.data && asideCombos.length === 0 && !p?.isCombo ? ASIDE_SUGGESTIONS : 0;
  const asideSuggestions = allSuggestions.slice(0, asideTakes);
  const gridSuggestions = allSuggestions.slice(asideTakes, asideTakes + GRID_SUGGESTIONS);

  return (
    <div className="home-page">
      <HomeHeader />
      <main className="shop-page">
        {product.loading && !p && <p className="home-loading">Đang tải sản phẩm...</p>}

        {notFound && (
          <div className="shop-card shop-empty-page">
            <h1 className="shop-title">Không tìm thấy sản phẩm</h1>
            <p>Sản phẩm không tồn tại hoặc đã ngừng bán.</p>
            <Link className="shop-btn primary" to="/products">Xem sản phẩm khác</Link>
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
              <Link to="/">Trang chủ</Link> / <Link to="/products">Sản phẩm</Link> / {p.category && <><Link to={`/categories/${p.category.slug}`}>{p.category.name}</Link> / </>}<span>{p.name}</span>
            </nav>
            <div className="shop-detail">
              {/* Bộ ảnh (ảnh chính + ảnh phụ) dính khi cuộn (máy tính) để cột thông tin dài không bỏ trống bên trái. */}
              <div className="shop-detail-media">
                <ProductGallery images={images} name={p.name} focus={optionImage} focusKey={selection.map((v) => v ?? "").join("\u001f")}
                  badge={buyable && unitDiscount > 0 ? <span className="shop-detail-badge">{formatDiscount(unitDiscount)}</span> : undefined} />
              </div>
              <div className="shop-detail-info">
                {/* Khối mua liền một khung trắng nổi: tên, quy cách, giá, số lượng, nút mua, Zalo, yêu thích, cam kết. */}
                <div className="shop-buy-box">
                  <div className="shop-buy-head">
                    <div className="shop-buy-title">
                      <h1>{p.name}</h1>
                      <div className="shop-buy-icons">
                        <button type="button" className={`shop-icon-btn${wish.has(p.id) ? " liked" : ""}`} aria-pressed={wish.has(p.id)}
                          aria-label={wish.has(p.id) ? "Bỏ khỏi yêu thích" : "Lưu vào yêu thích"} title={wish.has(p.id) ? "Đã lưu yêu thích" : "Lưu vào yêu thích"}
                          onClick={() => wish.toggle({ productId: p.id, slug: p.slug })}><HomeIcon name="heart" size={18} /></button>
                        <button type="button" className="shop-icon-btn" aria-label="Chia sẻ" title="Chia sẻ" onClick={() => void share()}><HomeIcon name="share" size={18} /></button>
                      </div>
                    </div>
                    <span className="sr-only" role="status">{shareNote}</span>
                    {shareNote && <span className="shop-share-note" aria-hidden="true">{shareNote}</span>}
                    <div className="shop-buy-meta">
                      {p.unit && <p className="shop-detail-unit">Quy cách: <b>{p.unit}</b></p>}
                    <div className="home-price shop-detail-price" aria-live="polite">
                      {/* Có phân loại mà chưa chọn đủ: hiện khoảng giá các phân loại. */}
                      {withOptions && !variant && range && range.min !== range.max
                        ? <strong className="shop-price-range">{formatVnd(range.min)} – {formatVnd(range.max)}</strong>
                        : <strong>{formatVnd(unitPrice)}</strong>}
                      {discounted && <del>{formatVnd(unitOriginal as number)}</del>}
                      {discounted && unitDiscount > 0 && <span className="shop-save">Tiết kiệm {formatVnd((unitOriginal as number) - unitPrice)}</span>}
                    </div>
                    </div>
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
                      <button className="shop-btn" onClick={buy}><HomeIcon name="cart" size={16} /> Thêm vào giỏ</button>
                      <button className="shop-btn primary" onClick={buy}>Mua ngay</button>
                    </div>
                  )}
                  <a className="shop-btn shop-zalo" href={ZALO.href} target="_blank" rel="noopener noreferrer">
                    <ZaloLogo /> Nhắn Zalo để tư vấn
                  </a>
                  {buyable && (() => {
                    // Tạm tính theo giỏ hiện có cộng số lượng đang chọn; phí chính thức chốt lúc đặt hàng.
                    const hint = freeShipHint(subtotal, discountedPrice(unitPrice, quantityDiscountPercent(p.quantityDiscounts, qty)) * qty);
                    return (
                      <div className={`shop-freeship${hint.reached ? " is-reached" : ""}`}>
                        <p><HomeIcon name="truck" size={16} /><span>{hint.reached
                          ? <>Đơn được <b>freeship</b></>
                          : <>Thêm <b>{formatVnd(hint.remaining)}</b> để freeship</>}</span></p>
                        <div className="shop-freeship-bar" role="progressbar" aria-label="Tiến tới miễn phí giao hàng" aria-valuemin={0} aria-valuemax={100} aria-valuenow={hint.percent}>
                          <span style={{ width: `${hint.percent}%` }} />
                        </div>
                      </div>
                    );
                  })()}
                  {/* Cam kết giao hàng, thanh toán, đổi trả, hotline (cùng nội dung dải cam kết trang chủ, bấm xem chính sách). */}
                  <ul className="shop-pledges" aria-label="Cam kết của Phúc Vị">
                    {PLEDGES.map((pl) => {
                      // Chỉ icon cho gọn; tên và chi tiết hiện khi rê chuột (title) và vẫn được trình đọc màn hình đọc.
                      const body = <><HomeIcon name={pl.icon} size={18} /><span className="sr-only">{pl.title}: {pl.detail}</span></>;
                      const tip = `${pl.title}: ${pl.detail}`;
                      return <li key={pl.title}>{pl.external ? <a href={pl.to} title={tip}>{body}</a> : <Link to={pl.to} title={tip}>{body}</Link>}</li>;
                    })}
                  </ul>
                </div>

                {/* Phần dưới khối mua lấp chỗ còn lại cho cao bằng cột ảnh (máy tính), dài hơn thì cuộn bên trong. */}
                <div className="shop-detail-rest">
                  {p.isCombo && p.comboItems && <ComboContents items={p.comboItems} />}
                  {asideCombos.length > 0
                    ? <ProductAside title="Mua theo combo" products={asideCombos} combos />
                    : !p.isCombo && <ProductAside title={sameCategory ? "Cùng danh mục" : "Có thể bạn cũng thích"} products={asideSuggestions} />}
                </div>
              </div>
            </div>

            {/* Màn rộng: mô tả bên trái, video bên phải (cùng hàng); thiếu một trong hai thì phần còn lại chiếm cả hàng. */}
            <div className={`shop-info-row${descBlocks.length > 0 && videos.length > 0 ? " has-both" : ""}`}>
              {/* Mô tả tách thành khối riêng, rộng vừa đọc; dòng viết hoa thành tiêu đề, "Nhãn: nội dung" in đậm nhãn. */}
              {descBlocks.length > 0 && (
                <section className="shop-desc" aria-labelledby="product-desc-title">
                  <h2 id="product-desc-title">Mô tả sản phẩm</h2>
                  <div id="product-desc-body" ref={descRef} className={`shop-desc-body${descLong && !descOpen ? " is-collapsed" : ""}`}>
                    <DescriptionBlocks blocks={descBlocks} />
                  </div>
                  {descLong && (
                    <button type="button" className="shop-desc-toggle" aria-expanded={descOpen} aria-controls="product-desc-body" onClick={() => setDescOpen((o) => !o)}>
                      {descOpen ? "Thu gọn" : "Xem thêm"} <HomeIcon name="chevron" size={16} />
                    </button>
                  )}
                </section>
              )}

              {videos.length > 0 && (
                <section className="shop-videos" aria-labelledby="product-videos-title">
                  <h2 id="product-videos-title">Video về sản phẩm</h2>
                  <VideoReels videos={videos} label="Video về sản phẩm" />
                </section>
              )}
            </div>

            {gridSuggestions.length > 0 && (
              <section className="shop-related" aria-labelledby="related-title">
                <h2 id="related-title">{sameCategory ? "Sản phẩm cùng danh mục" : "Có thể bạn cũng thích"}</h2>
                <div className="home-product-grid">{gridSuggestions.map((r) => <ProductCard product={r} key={r.id} />)}</div>
              </section>
            )}
            {(recentCards.data?.length ?? 0) > 0 && (
              <section className="shop-recent" aria-labelledby="recent-title">
                <h2 id="recent-title">Sản phẩm bạn đã xem</h2>
                <div className="home-product-grid">{recentCards.data!.map((r) => <ProductCard product={r} key={r.id} />)}</div>
              </section>
            )}
            {buyable && (
              <>
                {/* Thanh mua dính đáy (chỉ điện thoại, xem shop.css): cùng số lượng với khối mua phía trên. */}
                <div className="shop-buybar-space" aria-hidden="true" />
                <div className={`shop-buybar${buyInView ? "" : " is-shown"}`} inert={buyInView} aria-label="Mua nhanh" role="region">
                  <div className="shop-buybar-price">
                    <b className="shop-buybar-name">{p.name}</b>
                    <strong>{withOptions && !variant ? `Từ ${formatVnd(range?.min ?? unitPrice)}` : formatVnd(unitPrice * qty)}</strong>
                    <small>{withOptions && !variant ? "Chọn phân loại" : qty > 1 ? `${qty} × ${formatVnd(unitPrice)}` : variant ? variantLabel(variant.optionValues) : p.unit ?? "Giá bán"}</small>
                  </div>
                  <button className="shop-btn" onClick={buy}>Thêm vào giỏ</button>
                  <button className="shop-btn primary" onClick={buy}>Mua ngay</button>
                </div>
              </>
            )}
          </>
        )}
      </main>
      {p && choosing && (
        <BuyChoiceDialog title={p.name} imageUrl={optionImage ?? p.imageUrl} onClose={() => setChoosing(false)}
          price={withOptions && !variant && range && range.min !== range.max ? `${formatVnd(range.min)} – ${formatVnd(range.max)}` : formatVnd(discountedPrice(unitPrice, quantityDiscountPercent(p.quantityDiscounts, qty)))}
          onConfirm={() => { if (addSelected()) setChoosing(false); }}>
          {withOptions && (
            <>
              <OptionPicker options={p.options!} variants={p.variants!} selection={selection} missing={pickMissing}
                onChange={(next) => { setSelection(next); setPickMissing(false); }} />
              {pickMissing && missing.length > 0 && <p className="shop-option-hint" role="alert">Vui lòng chọn {missing.join(", ")}.</p>}
            </>
          )}
          {!!p.quantityDiscounts?.length && (
            <div className="shop-qty-deals">
              <span><HomeIcon name="gift" size={16} /> Mua nhiều giảm thêm</span>
              <ul>
                {p.quantityDiscounts.map((t) => (
                  <li key={t.minQuantity}>
                    <button type="button" className={t.percent === quantityDiscountPercent(p.quantityDiscounts, qty) ? "is-on" : undefined} aria-pressed={t.percent === quantityDiscountPercent(p.quantityDiscounts, qty)} onClick={() => setQty(Math.min(MAX_QTY, t.minQuantity))}>
                      Mua từ {t.minQuantity} giảm {t.percent}%
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="shop-choice-qty">
            <span>Số lượng</span>
            <div className="shop-qty" role="group" aria-label="Số lượng">
              <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1} aria-label="Giảm">−</button>
              <input inputMode="numeric" aria-label="Số lượng" value={qty}
                onChange={(e) => { const n = parseInt(e.target.value.replace(/\D/g, ""), 10); setQty(Number.isFinite(n) ? Math.min(MAX_QTY, Math.max(1, n)) : 1); }} />
              <button type="button" onClick={() => setQty((q) => Math.min(MAX_QTY, q + 1))} disabled={qty >= MAX_QTY} aria-label="Tăng">+</button>
            </div>
          </div>
        </BuyChoiceDialog>
      )}
      {p && <HomeSideRails endSelector=".home-footer, footer" />}
      <HomeFooter />
    </div>
  );
}

