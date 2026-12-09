import { useState, type CSSProperties, type FormEvent } from "react";
import { plainDescription } from "../lib/productDescription";
import { Link, useLocation, useNavigate } from "react-router";
import { useCart } from "../context/CartContext";
import { describeError } from "../lib/api";
import { fetchCategories, fetchProducts } from "../lib/catalog";
import { comboSummary } from "../lib/combo";
import { phoneError, sendConsultation } from "../lib/consultation";
import { excerpt } from "../lib/homeSections";
import { hasOptions, hasPriceRange } from "../lib/variants";
import { formatDiscount, formatVnd } from "../lib/money";
import { fetchArticles, formatArticleDate } from "../lib/news";
import { canBuy, useStockTracking } from "../lib/stockTracking";
import type { Category, Product } from "../lib/types";
import { LIVE, useAsync } from "../lib/useAsync";
import { PRODUCT_PLACEHOLDER } from "./CartDrawer";
import { ComboContents } from "./ComboContents";
import { HomeIcon } from "./Icon";
import { ProductCard } from "./ProductCard";
import { SectionHeading } from "./SectionHeading";
import { Marquee } from "./Marquee";
import { useMediaQuery } from "./useMediaQuery";

const productPath = (p: Pick<Product, "slug">) => `/products/${encodeURIComponent(p.slug)}`;

/* ───────── Sản phẩm nổi bật: một thẻ chi tiết lớn ───────── */

/** Số sản phẩm nổi bật tối đa lấy về (cái đầu hiện chi tiết, còn lại là ảnh nhỏ để đổi). */
const FEATURED_LIMIT = 6;

/** Thẻ chi tiết của một sản phẩm: ảnh lớn, tên, quy cách, mô tả ngắn, món trong set (nếu là combo), giá, nút mua. */
function FeaturedDetail({ product }: { product: Product }) {
  const { add } = useCart();
  const navigate = useNavigate();
  const tracking = useStockTracking();
  const available = canBuy(product.inStock, tracking);
  const onSale = available && product.discountPercent > 0;
  const summary = excerpt(plainDescription(product.description), 260);
  return (
    <article className="home-feature-card" aria-labelledby="featured-product-name">
      <Link className="home-feature-image" to={productPath(product)} tabIndex={-1} aria-hidden="true">
        <img src={product.imageUrl ?? PRODUCT_PLACEHOLDER} alt="" />
        {onSale && <span className="home-product-badge sale">{formatDiscount(product.discountPercent)}</span>}
      </Link>
      <div className="home-feature-body">
        <span className="home-feature-tag"><HomeIcon name="star" size={14} /> {product.isCombo ? "Combo nổi bật" : "Sản phẩm nổi bật"}</span>
        <h3 id="featured-product-name"><Link to={productPath(product)}>{product.name}</Link></h3>
        {product.unit && <p className="home-feature-unit">{product.unit}</p>}
        {summary && <p className="home-feature-desc">{summary}</p>}
        {product.isCombo && product.comboItems && <ComboContents items={product.comboItems} compact />}
        <div className="home-feature-price">
          <strong>{hasPriceRange(product) && <small className="home-price-from">Từ </small>}{formatVnd(product.price)}</strong>
          {product.originalPrice !== null && product.originalPrice > product.price && <del>{formatVnd(product.originalPrice)}</del>}
        </div>
        {tracking === true && <p className={`home-feature-stock${product.inStock ? "" : " is-out"}`}>{product.inStock ? "Còn hàng" : "Hết hàng"}</p>}
        <div className="home-feature-actions">
          {available && (
            <button type="button" className="home-btn primary" onClick={() => { if (hasOptions(product)) navigate(productPath(product)); else if (add(product)) navigate("/checkout"); }}>
              <HomeIcon name="cart" size={17} /> {hasOptions(product) ? "Chọn phân loại" : "Mua ngay"}
            </button>
          )}
          <Link className="home-btn" to={productPath(product)}>Xem chi tiết</Link>
        </div>
      </div>
    </article>
  );
}

/** Sản phẩm admin tick "nổi bật": cái đang chọn hiện chi tiết; có nhiều thì ảnh nhỏ bên dưới để đổi. Không có thì ẩn khối. */
export function FeaturedProductSection() {
  const { data, error } = useAsync((signal) => fetchProducts({ featured: true, pageSize: FEATURED_LIMIT }, signal), [], LIVE);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  if (error || !data || data.items.length === 0) return null;
  const current = data.items.find((p) => p.id === selectedId) ?? data.items[0];
  return (
    <section className="home-products-wrap is-featured" id="featured" aria-labelledby="featured-title">
      <div className="home-section">
        <SectionHeading eyebrow="Phúc Vị gợi ý" title="Sản phẩm nổi bật" id="featured-title" />
        <FeaturedDetail product={current} key={current.id} />
        {data.items.length > 1 && (
          <div className="home-feature-thumbs" role="group" aria-label="Chọn sản phẩm nổi bật khác">
            {data.items.map((p) => (
              <button key={p.id} type="button" aria-pressed={p.id === current.id} aria-label={p.name} title={p.name} onClick={() => setSelectedId(p.id)}>
                <img src={p.imageUrl ?? PRODUCT_PLACEHOLDER} alt="" loading="lazy" />
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

/* ───────── Sản phẩm theo danh mục: ảnh danh mục + 4 sản phẩm, nhiều hơn thì băng chuyền chạy liên tục ───────── */

/** Số sản phẩm hiện cạnh ảnh danh mục. */
const ROW_SIZE = 4;
/** Số sản phẩm tối đa chạy trong băng chuyền của một danh mục (còn lại xem ở trang danh mục). */
const MARQUEE_LIMIT = 24;
/** Điện thoại (khớp mốc 768px trong home.css): 2 thẻ một hàng. */
const MOBILE_ROW_QUERY = "(max-width: 767px)";
const MOBILE_ROW_SIZE = 2;

interface CategoryRow { category: Category; items: Product[]; total: number }

function CategoryRowBlock({ row }: { row: CategoryRow }) {
  const { category, items, total } = row;
  const to = `/categories/${encodeURIComponent(category.slug)}`;
  const titleId = `cat-row-${category.id}`;
  // Điện thoại chỉ thấy 2 thẻ một lúc nên từ 3 sản phẩm đã chạy băng chuyền; màn rộng thấy 4 thẻ.
  const mobile = useMediaQuery(MOBILE_ROW_QUERY);
  const running = items.length > (mobile ? MOBILE_ROW_SIZE : ROW_SIZE);
  // Danh mục có ảnh: ảnh làm nền mờ cả khối (mọi cỡ màn hình), sản phẩm nằm và chạy phía trên.
  const backdrop = !!category.imageUrl;
  return (
    <section className="home-cat-row" aria-labelledby={titleId}>
      <div className="home-cat-row-head">
        <h3 id={titleId}><Link to={to}>{category.name}</Link></h3>
        {total > ROW_SIZE && (
          <Link className="home-cat-more" to={to} aria-label={`Xem tất cả ${total} sản phẩm ${category.name}`}>
            <span>Xem tất cả {total}</span> <HomeIcon name="arrow" size={18} />
          </Link>
        )}
      </div>
      <div className={`home-cat-row-body${backdrop ? " has-backdrop" : ""}`}>
        {/* Ô đầu hàng: có ảnh thì chỉ hiện ảnh (tên đã ở tiêu đề hàng); chưa có ảnh thì ô màu kèm tên để không trống. */}
        <Link className={`home-cat-tile${category.imageUrl ? " has-image" : ""}`} to={to} tabIndex={-1} aria-hidden="true">
          {category.imageUrl
            ? <img src={category.imageUrl} alt="" loading="lazy" />
            : <span className="home-cat-tile-text"><b>{category.name}</b></span>}
        </Link>
        {running ? (
          <Marquee className="home-cat-marquee" items={items} getKey={(p) => p.id} render={(p) => <ProductCard product={p} />} label={`Sản phẩm ${category.name}`} />
        ) : (
        <div className="home-cat-products">
          {items.map((p) => <ProductCard product={p} key={p.id} />)}
          {/* Hàng chưa đủ 4 sản phẩm (không có ảnh nền): ô kế tiếp dẫn sang trang danh mục (lọc giá, sắp xếp) để hàng không bị trống.
              Có ảnh nền thì chỗ trống đã là ảnh, dùng link nhỏ ở mép bên dưới. */}
          {!backdrop && items.length < ROW_SIZE && (
            <Link className="home-cat-fill" to={to} style={{ "--fill-span": ROW_SIZE - items.length } as CSSProperties}>
              <span className="home-cat-fill-text">
                <b>Khám phá {category.name}</b>
                <small>Lọc theo giá, sắp xếp theo nhu cầu</small>
              </span>
              <HomeIcon name="arrow" size={22} />
            </Link>
          )}
        </div>
        )}
        {/* Mép phải mờ phủ lên khối có ảnh nền: rê chuột (máy tính) thì đậm lên, bấm vào mở trang danh mục đầy đủ. */}
        {backdrop && (
          <Link className="home-cat-explore" to={to} aria-label={`Khám phá ${category.name}`} title={`Khám phá ${category.name}`}>
            <span className="home-cat-explore-icon"><HomeIcon name="arrow" size={18} /></span>
            <span className="home-cat-explore-text">Khám phá</span>
          </Link>
        )}
      </div>
    </section>
  );
}

/**
 * Mỗi danh mục đang bật có sản phẩm là một hàng (có bao nhiêu danh mục hiện bấy nhiêu, theo thứ tự admin xếp).
 * Chưa có danh mục nào có sản phẩm thì trả null để trang chủ hiện lưới sản phẩm chung thay thế.
 */
export function useCategoryRows() {
  return useAsync(async (signal) => {
    const categories = await fetchCategories(signal);
    const pages = await Promise.all(categories.map((c) => fetchProducts({ categoryId: c.id, pageSize: MARQUEE_LIMIT }, signal)));
    return categories
      .map((category, i): CategoryRow => ({ category, items: pages[i].items, total: pages[i].pagination.total }))
      .filter((r) => r.items.length > 0);
  }, [], LIVE);
}

export function CategoryRowsSection({ rows }: { rows: CategoryRow[] }) {
  return (
    <section className="home-products-wrap" id="best-sellers" aria-labelledby="cat-rows-title">
      <div className="home-section">
        <SectionHeading eyebrow="Đặc sản tuyển chọn" title="Sản phẩm của Phúc Vị" id="cat-rows-title" />
        <div className="home-cat-rows" id="categories">
          {rows.map((r) => <CategoryRowBlock row={r} key={r.category.id} />)}
        </div>
      </div>
    </section>
  );
}

/* ───────── Câu chuyện ẩm thực: bài viết mới nhất, dẫn về trang tin ───────── */

export function FoodStorySection() {
  const { data, error } = useAsync((signal) => fetchArticles(signal, 1), [], LIVE);
  const article = data?.[0];
  if (error || !article) return null;
  const to = `/news/${encodeURIComponent(article.slug)}`;
  return (
    <section className="home-story" aria-labelledby="food-story-title">
      <div className="home-story-inner">
        <Link className="home-story-image" to={to} tabIndex={-1} aria-hidden="true">
          <img src={article.coverImageUrl} alt="" loading="lazy" />
        </Link>
        <div className="home-story-copy">
          <span className="home-story-eyebrow">Câu chuyện ẩm thực</span>
          <h2 id="food-story-title"><Link to={to}>{article.title}</Link></h2>
          {article.publishedAt && <time dateTime={article.publishedAt}>{formatArticleDate(article.publishedAt)}</time>}
          {article.excerpt && <p>{excerpt(article.excerpt, 320)}</p>}
          <div className="home-story-actions">
            <Link className="home-btn primary" to={to}>Đọc tiếp <HomeIcon name="arrow" size={16} /></Link>
            <Link className="home-story-all" to="/news">Xem tất cả bài viết</Link>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ───────── Set quà & combo ───────── */

/** Số thẻ combo thấy cùng lúc theo cỡ màn hình (khớp home.css); nhiều combo hơn thì chạy băng chuyền. */
const COMBO_COLS = { wide: 5, medium: 4, mobile: 2 } as const;

function ComboCard({ product }: { product: Product }) {
  const { add } = useCart();
  const navigate = useNavigate();
  const available = canBuy(product.inStock, useStockTracking());
  const items = product.comboItems ?? [];
  return (
    <article className={`home-combo-card${available ? "" : " is-sold-out"}`}>
      <Link className="home-combo-image" to={productPath(product)} tabIndex={-1} aria-hidden="true">
        <img src={product.imageUrl ?? PRODUCT_PLACEHOLDER} alt="" loading="lazy" />
        {!available && <span className="home-product-badge sold-out">Hết hàng</span>}
      </Link>
      <div className="home-combo-body">
        <h3><Link to={productPath(product)}>{product.name}</Link></h3>
        {items.length > 0 && <p className="home-combo-items">Gồm: {comboSummary(items)}</p>}
        <div className="home-price">
          <strong>{formatVnd(product.price)}</strong>
          {product.originalPrice !== null && product.originalPrice > product.price && <del>{formatVnd(product.originalPrice)}</del>}
        </div>
        <button type="button" className="home-btn primary" disabled={!available} onClick={() => { if (add(product)) navigate("/checkout"); }}>
          {available ? <>Mua ngay <HomeIcon name="arrow" size={15} /></> : "Hết hàng"}
        </button>
      </div>
    </article>
  );
}

/**
 * Combo / set quà admin tạo (nút "Tạo combo / set quà" ở trang Sản phẩm). Tối đa 5 thẻ một hàng trên máy tính
 * (4 trên máy tính bảng, 2 trên điện thoại); nhiều hơn thì thành băng chuyền chạy qua hết (tối đa MARQUEE_LIMIT).
 * Chưa có combo nào thì ẩn khối.
 */
export function GiftComboSection() {
  const { data, error } = useAsync((signal) => fetchProducts({ combo: true, pageSize: MARQUEE_LIMIT }, signal), [], LIVE);
  const wide = useMediaQuery("(min-width: 1100px)");
  const mobile = useMediaQuery(MOBILE_ROW_QUERY);
  if (error || !data || data.items.length === 0) return null;
  const cols = wide ? COMBO_COLS.wide : mobile ? COMBO_COLS.mobile : COMBO_COLS.medium;
  const total = data.pagination.total;
  return (
    <section className="home-products-wrap" id="combos" aria-labelledby="combos-title">
      <div className="home-section">
        <SectionHeading eyebrow="Quà tặng" title="Set quà & combo" id="combos-title" />
        {data.items.length > cols
          ? <Marquee className="home-combo-marquee" items={data.items} getKey={(p) => p.id} render={(p) => <ComboCard product={p} />} label="Set quà và combo" />
          : <div className="home-combo-grid">{data.items.map((p) => <ComboCard product={p} key={p.id} />)}</div>}
        {total > cols && (
          <div className="home-combo-all">
            <Link className="home-btn" to="/search?loai=combo">Xem tất cả {total} set quà <HomeIcon name="arrow" size={15} /></Link>
          </div>
        )}
      </div>
    </section>
  );
}

/* ───────── Để lại số điện thoại nhận tư vấn (lưu vào admin: Yêu cầu tư vấn) ───────── */

export function ConsultationSection() {
  const { pathname } = useLocation();
  const [phone, setPhone] = useState("");
  const [state, setState] = useState<{ kind: "idle" | "sending" | "done" } | { kind: "error"; message: string }>({ kind: "idle" });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const problem = phoneError(phone);
    if (problem) { setState({ kind: "error", message: problem }); return; }
    setState({ kind: "sending" });
    try {
      await sendConsultation({ phone: phone.trim(), sourcePath: pathname });
      setState({ kind: "done" });
      setPhone("");
    } catch (err) {
      setState({ kind: "error", message: describeError(err, "Chưa gửi được, vui lòng thử lại.") });
    }
  };
  const invalid = state.kind === "error";
  return (
    <section className="home-consult" id="consultation" aria-labelledby="consult-title">
      <div className="home-consult-inner">
        <div className="home-consult-copy">
          <span>Tư vấn miễn phí</span>
          <h2 id="consult-title">Để lại số điện thoại nhận tư vấn set quà phù hợp</h2>
          <p>Phúc Vị sẽ gọi lại để gợi ý sản phẩm, set quà theo nhu cầu và ngân sách của bạn.</p>
        </div>
        {state.kind === "done" ? (
          <p className="home-consult-done" role="status"><HomeIcon name="check" size={20} /> Đã nhận số điện thoại của bạn. Phúc Vị sẽ gọi lại tư vấn.</p>
        ) : (
          <form className="home-consult-form" onSubmit={submit} noValidate>
            <label htmlFor="consult-phone" className="sr-only">Số điện thoại</label>
            <div className="home-consult-field">
              <input id="consult-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="Nhập số điện thoại của bạn" value={phone} maxLength={20}
                aria-invalid={invalid} aria-describedby={invalid ? "consult-error" : undefined}
                onChange={(e) => { setPhone(e.target.value); if (invalid) setState({ kind: "idle" }); }} />
              <button type="submit" disabled={state.kind === "sending"}>
                {state.kind === "sending" ? "Đang gửi..." : <><HomeIcon name="phone" size={16} /> Gọi cho tôi</>}
              </button>
            </div>
            {invalid && <p id="consult-error" className="home-consult-error" role="alert">{state.message}</p>}
          </form>
        )}
      </div>
    </section>
  );
}
