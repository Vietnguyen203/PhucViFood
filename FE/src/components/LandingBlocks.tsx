import { TetEffects } from "./TetEffects";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import { countdownParts, describeCountdown } from "../lib/countdown";
import { parseRichText } from "../lib/infoPages";
import { type LandingBackground, blockAnchors, cardButtonLabel, groupBlocks, landingTarget, opensDetail, type LandingTheme, type ResolvedBlock } from "../lib/landing";
import { HomeIcon } from "./Icon";
import { ScrollRow } from "./ScrollRow";
import { ProductCard } from "./ProductCard";
import { RichText } from "./RichText";
import { useCart } from "../context/CartContext";
import { formatVnd } from "../lib/money";
import { canBuy, useStockTracking } from "../lib/stockTracking";
import { hasOptions, hasPriceRange } from "../lib/variants";
import "../landing.css";

/** Khối sản phẩm có nhiều hơn chừng này món (một hàng ở máy tính) thì thành hàng khách tự vuốt. */
const SWIPE_FROM = 4;

/** Nút hoặc link theo đích admin đặt: trang trong cửa hàng, link ngoài (tab mới), gọi điện; đích lạ thì không hiện nút. */
function LandingLink({ url, className, children }: { url: string | undefined; className?: string; children: ReactNode }) {
  const t = landingTarget(url);
  if (t.kind === "anchor") return (
    <a className={className} href={`#${t.id}`} onClick={(e) => {
      const el = document.getElementById(t.id);
      if (!el) return;
      e.preventDefault();
      el.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
      history.replaceState(null, "", `#${t.id}`);
    }}>{children}</a>
  );
  if (t.kind === "internal") return <Link className={className} to={t.to}>{children}</Link>;
  if (t.kind === "external") return <a className={className} href={t.href} target="_blank" rel="noopener noreferrer">{children}</a>;
  if (t.kind === "tel") return <a className={className} href={t.href}>{children}</a>;
  return null;
}

/** Văn bản admin gõ (đoạn, tiêu đề nhỏ, danh sách, chữ đậm, link): tiêu đề nhỏ là h3 vì khối đã có tiêu đề h2. */
function Paragraphs({ text }: { text?: string }) {
  return <RichText blocks={parseRichText(text ?? "")} headingLevel={3} />;
}

/** Tiêu đề mục (dùng chung kiểu trang chủ); không có tiêu đề lẫn mô tả thì không hiện. */
function Heading({ title, text }: { title?: string; text?: string }) {
  if (!title && !text) return null;
  return (
    <div className="home-section-heading lp-heading">
      {/* Họa tiết hai bên tiêu đề đổi theo chủ đề (CSS --lp-motif), chỉ để trang trí. */}
      {title && <h2><span className="lp-motif" aria-hidden="true" /><span className="lp-heading-text">{title}</span><span className="lp-motif" aria-hidden="true" /></h2>}
      {text && <p>{text}</p>}
    </div>
  );
}

type LinkItem = Extract<ResolvedBlock, { type: "links" }>["items"][number];

/**
 * Mua set quà ngay trong cửa sổ: giá thật của sản phẩm gắn với thẻ, "Mua ngay" bỏ vào giỏ (giỏ tự mở) rồi đóng cửa sổ;
 * sản phẩm có phân loại thì sang trang sản phẩm để chọn.
 */
function SetBuy({ product, onBought }: { product: NonNullable<LinkItem["product"]>; onBought: () => void }) {
  const { add } = useCart();
  const available = canBuy(product.inStock, useStockTracking());
  return (
    <div className="lp-modal-buy">
      <div className="home-price">
        <strong>{hasPriceRange(product) && <small className="home-price-from">Từ </small>}{formatVnd(product.price)}</strong>
        {product.originalPrice !== null && product.originalPrice > product.price && <del>{formatVnd(product.originalPrice)}</del>}
      </div>
      {!available
        ? <span className="lp-modal-soldout">Hết hàng</span>
        : hasOptions(product)
          ? <Link className="lp-modal-cta is-buy" to={`/products/${encodeURIComponent(product.slug)}`}>Chọn phân loại <HomeIcon name="arrow" size={16} /></Link>
          : <button type="button" className="lp-modal-cta is-buy" onClick={() => { if (add(product)) onBought(); }}>Mua ngay <HomeIcon name="cart" size={16} /></button>}
    </div>
  );
}

/** Cửa sổ xem set quà: ảnh lớn, tên, mô tả, giá và nút mua (thẻ có sản phẩm bán), nút nhắn Zalo. Esc, bấm nền tối hoặc nút đóng để tắt; trả tiêu điểm về thẻ đã mở. */
function SetDetailModal({ item, theme, onClose }: { item: LinkItem; theme: string | undefined; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { onClose(); return; }
      // Giữ tiêu điểm trong cửa sổ khi bấm Tab.
      if (e.key !== "Tab" || !boxRef.current) return;
      const els = [...boxRef.current.querySelectorAll<HTMLElement>("a[href], button")];
      const first = els[0], last = els[els.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; opener?.focus?.(); };
  }, [onClose]);
  // Gắn vào body (khung trang có container query nên position: fixed bên trong không phủ cả màn hình); giữ màu chủ đề của trang.
  return createPortal(
    <div className="lp-root lp-portal" data-theme={theme}>
    <div className="lp-modal" role="dialog" aria-modal="true" aria-label={item.label} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="lp-modal-box" ref={boxRef}>
        <button ref={closeRef} type="button" className="lp-modal-close" onClick={onClose} aria-label="Đóng"><HomeIcon name="close" size={20} /></button>
        <div className="lp-modal-media">
          <img src={item.imageUrl} alt={item.label} />
          {item.badge && <span className="lp-card-badge">{item.badge}</span>}
        </div>
        <div className="lp-modal-body">
          <h3>{item.label}</h3>
          {item.text && <p>{item.text}</p>}
          {item.product && <SetBuy product={item.product} onBought={onClose} />}
          <LandingLink className={`lp-modal-cta${item.product ? " is-secondary" : ""}`} url={item.linkUrl}>{cardButtonLabel(item.linkUrl, item.ctaLabel)} <HomeIcon name="arrow" size={16} /></LandingLink>
        </div>
      </div>
    </div>
    </div>,
    document.body,
  );
}

/** Thẻ set quà kiểu thẻ: ảnh, nhãn góc, tên, nút. Set quà dẫn sang Zalo thì bấm mở cửa sổ xem chi tiết, còn lại là link. */
function LinkCard({ item, onOpen }: { item: LinkItem; onOpen: () => void }) {
  const detail = opensDetail(item);
  const inner = (
    <>
      <span className="lp-card-media">
        {item.imageUrl ? <img src={item.imageUrl} alt="" loading="lazy" /> : <span className="lp-card-noimg" aria-hidden="true"><HomeIcon name="heart" size={34} /></span>}
        {item.badge && <span className="lp-card-badge">{item.badge}</span>}
      </span>
      <span className="lp-card-body">
        <b>{item.label}</b>
        {item.text && <small>{item.text}</small>}
        <span className="lp-card-btn" aria-hidden="true">{detail ? "Xem chi tiết" : cardButtonLabel(item.linkUrl, item.ctaLabel)} <HomeIcon name="arrow" size={15} /></span>
      </span>
    </>
  );
  if (detail) return <button type="button" className="lp-card" onClick={onOpen} aria-haspopup="dialog" aria-label={`Xem chi tiết ${item.label}`}>{inner}</button>;
  return <LandingLink className="lp-card" url={item.linkUrl}>{inner}</LandingLink>;
}

/** Lưới thẻ của Ô dẫn đường kiểu thẻ (set quà); cửa sổ chi tiết nằm ngoài danh sách. `more`: ô "Xem thêm" cuối hàng. */
function LinkCards({ items, more }: { items: LinkItem[]; more?: ReactNode }) {
  const [open, setOpen] = useState<number | null>(null);
  const [theme, setTheme] = useState<string>();
  const list = useRef<HTMLUListElement>(null);
  const item = open === null ? undefined : items[open];
  const show = (i: number) => { setTheme(list.current?.closest(".lp-root")?.getAttribute("data-theme") ?? undefined); setOpen(i); };
  return (
    <>
      <ul ref={list} className={`lp-cards is-links${more ? " has-more" : ""}`} style={{ "--lp-card-cols": Math.min(items.length, 4) } as CSSProperties}>
        {items.map((it, i) => <li key={i}><LinkCard item={it} onOpen={() => show(i)} /></li>)}
        {more}
      </ul>
      {item && <SetDetailModal item={item} theme={theme} onClose={() => setOpen(null)} />}
    </>
  );
}

type CountdownBlock = Extract<ResolvedBlock, { type: "countdown" }>;

/**
 * Đếm ngược tới block.endsAt: số chạy mỗi giây (tắt chuyển động thì bỏ ô giây, cập nhật mỗi phút).
 * Hết giờ: hiện endedText, không có thì ẩn khối. Số to để aria-hidden, trình đọc màn hình đọc câu tóm tắt.
 */
function LandingCountdown({ block }: { block: CountdownBlock }) {
  const [reduce] = useState(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [now, setNow] = useState(() => Date.now());
  const parts = countdownParts(block.endsAt, now);
  const ended = !parts || parts.ended;
  useEffect(() => {
    if (ended) return;
    const t = window.setInterval(() => setNow(Date.now()), reduce ? 30_000 : 1000);
    return () => window.clearInterval(t);
  }, [ended, reduce]);
  if (ended && !block.endedText) return null;
  const units: Array<[number, string]> = parts && !ended
    ? [[parts.days, "Ngày"], [parts.hours, "Giờ"], [parts.minutes, "Phút"], ...(reduce ? [] : [[parts.seconds, "Giây"] as [number, string]])]
    : [];
  return (
    <section className="lp-section lp-countdown">
      {block.eyebrow && <span className="lp-eyebrow">{block.eyebrow}</span>}
      <h2>{block.title}</h2>
      {ended ? <p className="lp-countdown-ended">{block.endedText}</p> : (
        <>
          <p className="sr-only">{parts && describeCountdown(parts)}</p>
          <ol className="lp-countdown-units" aria-hidden="true">
            {units.map(([n, label]) => <li key={label}><b>{String(n).padStart(2, "0").split("").map((d, i) => <span key={`${i}-${d}`} className="t-digit">{d}</span>)}</b><span>{label}</span></li>)}
          </ol>
          <Paragraphs text={block.text} />
        </>
      )}
      {block.ctaLabel && <LandingLink className="shop-btn primary lp-cta-btn" url={block.ctaUrl}>{block.ctaLabel} <HomeIcon name="arrow" size={16} /></LandingLink>}
    </section>
  );
}

/** Một khối như khách thấy (dùng ở trang khách và ô xem trước từng khối trong admin). */
type PanelBlock = Extract<ResolvedBlock, { type: "audience" | "business" }>;

/** Khung chữ + ảnh cho Tặng ai (icon tim) và Quà doanh nghiệp (icon dấu tích); hai khung liền nhau thì nằm cạnh nhau. */
function PanelCard({ block }: { block: PanelBlock }) {
  return (
    <div className={`lp-pcard is-${block.type}${block.imageUrl ? " has-image" : ""}`}>
      <div className="lp-pcard-body">
        {block.title && <h2>{block.title}</h2>}
        <Paragraphs text={block.text} />
        <ul className="lp-pcard-list">
          {block.items.map((it, i) => (
            <li key={i}>
              <span className="lp-pcard-icon" aria-hidden="true"><HomeIcon name={block.type === "business" ? "check" : "heart"} size={15} /></span>
              <span><b>{it.label}</b>{it.text && <small>{it.text}</small>}</span>
            </li>
          ))}
        </ul>
        {block.ctaLabel && <LandingLink className="shop-btn primary lp-cta-btn" url={block.ctaUrl}>{block.ctaLabel} <HomeIcon name="arrow" size={16} /></LandingLink>}
      </div>
      {block.imageUrl && <img className="lp-pcard-image" src={block.imageUrl} alt="" loading="lazy" />}
    </div>
  );
}

/** Số sao khách chấm: đọc thành câu cho trình đọc màn hình, các ngôi sao chỉ để nhìn. */
function Stars({ value }: { value: number }) {
  return (
    <span className="lp-stars" role="img" aria-label={`${value} trên 5 sao`}>
      {[1, 2, 3, 4, 5].map((n) => <span key={n} aria-hidden="true" className={n <= value ? "is-on" : undefined}>★</span>)}
    </span>
  );
}

type FeaturesBlock = Extract<ResolvedBlock, { type: "features" }>;
type CtaBlock = Extract<ResolvedBlock, { type: "cta" }>;

/** Dải cuối trang: cam kết và lời kêu gọi gộp chung một nền tối (khi khối Cam kết đứng ngay trước khối Kêu gọi liên hệ). */
function ClosingBand({ features, cta, index, ctaIndex, ids }: { features: FeaturesBlock; cta: CtaBlock; index: number; ctaIndex: number; /** Neo của mọi khối, theo vị trí. */ ids: string[] }) {
  return (
    <section className="lp-section lp-band">
      <div data-block={index} id={ids[index]}>
        {features.title && <p className="lp-band-eyebrow">{features.title}</p>}
        <ul className="lp-band-features">
          {features.items.map((it, i) => (
            <li key={i}>
              <span className="lp-band-icon" aria-hidden="true"><HomeIcon name="check" size={16} /></span>
              <span><b>{it.title}</b>{it.text && <small>{it.text}</small>}</span>
            </li>
          ))}
        </ul>
      </div>
      <div data-block={ctaIndex} id={ids[ctaIndex]} className="lp-band-cta">
        <h2>{cta.title}</h2>
        <Paragraphs text={cta.text} />
        <LandingLink className="shop-btn primary lp-cta-btn" url={cta.ctaUrl}>{cta.ctaLabel} <HomeIcon name="arrow" size={16} /></LandingLink>
      </div>
    </section>
  );
}

export function LandingBlockView({ block, isFirstHero }: { block: ResolvedBlock; isFirstHero: boolean }) {
  switch (block.type) {
    case "hero": {
      const Title = isFirstHero ? "h1" : "h2";
      // Mọi banner theo bày trí chung (trang mẫu): tràn hết bề ngang, ảnh làm nền, màu chủ đề đậm dần từ trái, chữ bên trái.
      // Trường layout cũ (cover/split/panel) vẫn giữ trong dữ liệu nhưng không còn đổi giao diện.
      return (
        <section className={`lp-hero is-panel${block.imageUrl ? " has-image" : ""}`}>
          <div className="lp-hero-text">
            {block.eyebrow && <span className="lp-eyebrow">{block.eyebrow}</span>}
            <Title>{block.title}</Title>
            <Paragraphs text={block.text} />
            {block.ctaLabel && <LandingLink className="shop-btn primary lp-cta-btn" url={block.ctaUrl}>{block.ctaLabel} <HomeIcon name="arrow" size={16} /></LandingLink>}
            {block.note && <p className="lp-hero-note">{block.note}</p>}
          </div>
          {block.imageUrl && <img className="lp-hero-image" src={block.imageUrl} alt="" />}
        </section>
      );
    }
    case "text":
      // Không ảnh: tiêu đề mục căn giữa như các khối khác; có ảnh: tiêu đề nằm cùng cột chữ, cạnh ảnh.
      return (
        <section className={`lp-section lp-text${block.imageUrl ? ` has-image is-${block.imageSide ?? "right"}` : ""}`}>
          {!block.imageUrl && <Heading title={block.title} />}
          <div className="lp-text-body">
            {block.imageUrl && block.title && <h2>{block.title}</h2>}
            <Paragraphs text={block.text} />
          </div>
          {block.imageUrl && <img className="lp-text-image" src={block.imageUrl} alt="" loading="lazy" />}
        </section>
      );
    case "letter":
      return (
        <section className="lp-section">
          <article className="lp-letter">
            {block.eyebrow && <span className="lp-eyebrow">{block.eyebrow}</span>}
            {block.title && <h2>{block.title}</h2>}
            {block.greeting && <p className="lp-letter-greeting">{block.greeting}</p>}
            <Paragraphs text={block.text} />
            {block.signature && <p className="lp-letter-signature">{block.signature}</p>}
          </article>
        </section>
      );
    case "audience":
    case "business":
      return <section className="lp-section"><div className="lp-pair is-single"><PanelCard block={block} /></div></section>;
    case "categories":
      // Danh mục đã ẩn, đã xóa bị bỏ khi lấy dữ liệu; không còn thẻ nào thì không hiện khối.
      if (block.items.length === 0) return null;
      return (
        <section className="lp-section">
          <Heading title={block.title} text={block.text} />
          <ul className="lp-cards">
            {block.items.map((it) => (
              <li key={it.categorySlug}>
                <Link className="lp-card" to={`/categories/${it.categorySlug}`}>
                  <span className="lp-card-media">
                    {it.imageUrl ? <img src={it.imageUrl} alt="" loading="lazy" /> : <span className="lp-card-noimg" aria-hidden="true"><HomeIcon name="leaf" size={34} /></span>}
                  </span>
                  <span className="lp-card-body">
                    <b>{it.name}</b>
                    {it.text && <small>{it.text}</small>}
                    <span className="lp-card-btn" aria-hidden="true">Xem ngay <HomeIcon name="arrow" size={15} /></span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      );
    case "products":
      return (
        <section className="lp-section">
          <Heading title={block.title} text={block.text} />
          {block.products.length > 0 ? (
            <div className="lp-products-row">
              {block.products.length > SWIPE_FROM
                // Nhiều hơn một hàng: hàng khách tự vuốt như trang chủ (máy tính có nút mũi tên).
                ? <ScrollRow className="lp-swipe" label={block.title ?? "Sản phẩm"} prevLabel="Xem các sản phẩm trước" nextLabel="Xem các sản phẩm tiếp">{block.products.map((p) => <li key={p.id}><ProductCard product={p} /></li>)}</ScrollRow>
                : <div className="home-product-grid">{block.products.map((p) => <ProductCard key={p.id} product={p} />)}</div>}
              {/* Ô cố định cuối hàng: sang trang tất cả sản phẩm. */}
              <Link className="lp-card-more lp-products-more" to="/products">
                <span>Xem tất cả sản phẩm</span>
                <span className="lp-card-more-arrow" aria-hidden="true"><HomeIcon name="arrow" size={18} /></span>
              </Link>
            </div>
          ) : (
            <p className="lp-empty">Sản phẩm đang được cập nhật. <Link to="/search">Xem tất cả sản phẩm</Link></p>
          )}
        </section>
      );
    case "links":
      // Kiểu thẻ: ảnh lớn ở trên, nhãn góc, nút "Xem ngay" (cả thẻ là một link, nút chỉ để nhìn).
      if (block.layout === "cards") {
        // Ô "Xem thêm" cuối hàng (như trang mẫu): chỉ hiện khi có đích hợp lệ.
        const hasMore = !!block.moreUrl && landingTarget(block.moreUrl).kind !== "none";
        return (
        <section className="lp-section">
          <Heading title={block.title} text={block.text} />
          <LinkCards items={block.items} more={hasMore && (
            <li className="lp-card-more-item">
              <LandingLink className="lp-card-more" url={block.moreUrl}>
                <span>{block.moreLabel?.trim() || "Xem thêm lựa chọn khác"}</span>
                <span className="lp-card-more-arrow" aria-hidden="true"><HomeIcon name="arrow" size={18} /></span>
              </LandingLink>
            </li>
          )} />
        </section>
        );
      }
      return (
        <section className="lp-section">
          <Heading title={block.title} text={block.text} />
          <ul className="lp-links">
            {block.items.map((it, i) => (
              <li key={i}>
                <LandingLink className="lp-link-card" url={it.linkUrl}>
                  {it.imageUrl && <img src={it.imageUrl} alt="" loading="lazy" />}
                  <span className="lp-link-text"><b>{it.label}</b>{it.text && <small>{it.text}</small>}</span>
                  <HomeIcon name="arrow" size={16} />
                </LandingLink>
              </li>
            ))}
          </ul>
        </section>
      );
    case "features":
      return (
        <section className="lp-section">
          <Heading title={block.title} />
          <ul className="lp-features">
            {block.items.map((it, i) => (
              <li key={i}>
                <span className="lp-feature-icon"><HomeIcon name="check" size={18} /></span>
                <span><b>{it.title}</b>{it.text && <small>{it.text}</small>}</span>
              </li>
            ))}
          </ul>
        </section>
      );
    case "testimonials":
      return (
        <section className="lp-section">
          <Heading title={block.title} />
          <ul className="lp-quotes">
            {block.items.map((it, i) => (
              <li key={i}>
                <figure>
                  {it.rating && <Stars value={it.rating} />}
                  <blockquote><p>“{it.text}”</p></blockquote>
                  <figcaption><b>{it.name}</b>{it.role && <span>{it.role}</span>}{it.product && <small>{it.product}</small>}</figcaption>
                </figure>
              </li>
            ))}
          </ul>
        </section>
      );
    case "countdown":
      return <LandingCountdown block={block} />;
    case "cta":
      return (
        <section className="lp-section lp-cta">
          <h2>{block.title}</h2>
          <Paragraphs text={block.text} />
          <LandingLink className="shop-btn primary lp-cta-btn" url={block.ctaUrl}>{block.ctaLabel}</LandingLink>
        </section>
      );
  }
}

/** Hiển thị các khối của landing page theo thứ tự admin xếp. Không có khối đầu trang thì dùng tên trang làm tiêu đề. */
export function LandingBlocks({ title, theme, blocks, background }: { title: string; theme: LandingTheme; blocks: ResolvedBlock[]; /** Ảnh nền phủ cả trang, kèm độ đậm. */ background?: LandingBackground | null }) {
  const firstHero = blocks.findIndex((b) => b.type === "hero");
  const groups = groupBlocks(blocks);
  // id của khối: nút "#neo" (chọn ở mục Khối trên trang này) cuộn tới.
  const ids = blockAnchors(blocks);
  return (
    <div className="lp-root" data-theme={theme} data-bg={background ? "" : undefined}>
    {background && <div className="lp-bg" aria-hidden="true" style={{ backgroundImage: `url(${JSON.stringify(background.imageUrl)})`, opacity: background.opacity / 100 }} />}
    {theme === "TET" && <TetEffects />}
    <div className="lp-page">
      {firstHero === -1 && <h1 className="shop-title lp-title">{title}</h1>}
      {/* data-block: khung xem trước của admin cuộn tới khối đang sửa. Khối trống không hiện. */}
      {groups.map((g) => {
        if (g.kind === "pair") return (
          <section key={g.index} className="lp-section">
            <div className="lp-pair">
              <div data-block={g.index} id={ids[g.index]}><PanelCard block={g.a} /></div>
              <div data-block={g.bIndex} id={ids[g.bIndex]}><PanelCard block={g.b} /></div>
            </div>
          </section>
        );
        if (g.kind === "band") return <ClosingBand key={g.index} features={g.features} cta={g.cta} index={g.index} ctaIndex={g.bIndex} ids={ids} />;
        return <div key={g.index} data-block={g.index} id={ids[g.index]}><LandingBlockView block={g.block} isFirstHero={g.index === firstHero} /></div>;
      })}
      {groups.length === 0 && <p className="lp-empty">Trang đang được cập nhật nội dung.</p>}
    </div>
    </div>
  );
}
