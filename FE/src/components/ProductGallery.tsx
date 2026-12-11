import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { wrapIndex } from "../lib/productGallery";
import { useMediaQuery } from "./useMediaQuery";

/** Thời gian mỗi ảnh khi tự chuyển (ms). */
const AUTOPLAY_MS = 4000;

/**
 * Bộ ảnh trang sản phẩm: ảnh lớn kèm hàng ảnh nhỏ để chọn. Có nút ‹ › trên ảnh lớn, phím ← → khi đang focus bộ ảnh,
 * vuốt ngang trên điện thoại; bấm ảnh lớn để xem phóng to (hộp thoại, Esc để đóng). Chỉ một ảnh thì hiện như ảnh đơn (không có nút, không có hàng ảnh nhỏ).
 * Nhiều ảnh thì tự chuyển như banner; dừng khi rê chuột, dùng bàn phím, chạm, mở ảnh phóng to, tab bị ẩn,
 * hoặc máy đặt giảm chuyển động. Chuyển tay thì đếm lại từ đầu.
 */
export function ProductGallery({ images, name, badge, focus, focusKey }: {
  images: string[]; name: string; badge?: React.ReactNode;
  /** Ảnh cần hiện ngay (vd ảnh của phân loại khách vừa chọn): đổi thì nhảy tới ảnh đó và dừng tự chuyển tới khi khách tự chuyển ảnh. */
  focus?: string | null;
  /** Đổi mỗi lần khách chọn lại (vd chuỗi lựa chọn): để nhảy lại tới `focus` cả khi ảnh không đổi (hai loại chung ảnh, khách đã lướt đi ảnh khác). */
  focusKey?: string;
}) {
  // Mở trang mà đã có lựa chọn thì hiện đúng ảnh đó ngay từ lần vẽ đầu (không nháy ảnh 1).
  const [active, setActive] = useState(() => Math.max(0, focus ? images.indexOf(focus) : 0));
  const n = images.length;
  const many = n > 1;
  const thumbs = useRef<HTMLDivElement>(null);
  const touchX = useRef<number | null>(null);
  const zoom = useRef<HTMLDialogElement>(null);
  // Đang giữ ảnh của phân loại đã chọn (không tự chuyển đi mất).
  const [pinned, setPinned] = useState(() => !!focus && images.includes(focus));
  const imagesKey = images.join("|");
  const lastImages = useRef(imagesKey);
  // Một effect duy nhất (không phụ thuộc thứ tự effect): có focus thì nhảy tới và giữ; không có thì thôi giữ,
  // đổi bộ ảnh thì về ảnh đầu. useLayoutEffect để đổi ảnh trước khi trình duyệt vẽ, tránh nháy.
  useLayoutEffect(() => {
    const changed = lastImages.current !== imagesKey;
    lastImages.current = imagesKey;
    const i = focus ? images.indexOf(focus) : -1;
    if (i >= 0) { setActive(i); setPinned(true); return; }
    setPinned(false);
    if (changed) setActive(0);
  }, [imagesKey, focus, focusKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);
  const [touching, setTouching] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [hidden, setHidden] = useState(() => typeof document !== "undefined" && document.hidden);
  useEffect(() => {
    const onVis = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);
  const autoplay = many && !reduceMotion;
  const running = autoplay && !pinned && !hover && !focused && !touching && !zoomOpen && !hidden;
  useEffect(() => {
    if (!running) return;
    const t = window.setTimeout(() => setActive((a) => wrapIndex(a + 1, n)), AUTOPLAY_MS);
    return () => window.clearTimeout(t);
  }, [running, active, n]);

  const go = (i: number) => { setPinned(false); setActive(wrapIndex(i, n)); };
  const step = (d: -1 | 1) => { setPinned(false); setActive((a) => wrapIndex(a + d, n)); };
  // Giữ ảnh nhỏ đang chọn trong tầm nhìn khi hàng ảnh nhỏ cuộn ngang.
  useEffect(() => {
    // Chỉ cuộn hàng ảnh nhỏ (không dùng scrollIntoView để trang không bị kéo theo).
    const box = thumbs.current;
    const el = box?.children[active] as HTMLElement | undefined;
    if (!box || !el) return;
    // Hàng hiện 4 ô: ảnh đang hiện ra ngoài khung thì trượt (mượt, trừ khi máy bật giảm chuyển động).
    const left = el.getBoundingClientRect().left - box.getBoundingClientRect().left + box.scrollLeft;
    const to = left < box.scrollLeft ? left : left + el.offsetWidth > box.scrollLeft + box.clientWidth ? left + el.offsetWidth - box.clientWidth : null;
    if (to !== null) box.scrollTo({ left: to, behavior: reduceMotion ? "auto" : "smooth" });
  }, [active, reduceMotion]);

  return (
    <div className="shop-gallery" role={many ? "region" : undefined} aria-roledescription={many ? "bộ ảnh" : undefined} aria-label={many ? `Ảnh ${name}` : undefined}
      onMouseEnter={many ? () => setHover(true) : undefined} onMouseLeave={many ? () => setHover(false) : undefined}
      onFocus={many ? (e) => setFocused(e.target.matches(":focus-visible")) : undefined} /* chỉ dừng khi dùng bàn phím; bấm chuột thì vẫn chạy khi rời chuột */
      onBlur={many ? (e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false); } : undefined}
      onKeyDown={many ? (e) => {
        if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
        if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
      } : undefined}>
      <div className="shop-detail-image"
        onTouchStart={many ? (e) => { touchX.current = e.touches[0].clientX; setTouching(true); } : undefined}
        onTouchEnd={many ? (e) => {
          const start = touchX.current; touchX.current = null;
          window.setTimeout(() => setTouching(false), AUTOPLAY_MS); // vừa chạm xong thì chờ thêm một nhịp mới tự chuyển
          const dx = start === null ? 0 : e.changedTouches[0].clientX - start;
          if (Math.abs(dx) > 40) step(dx < 0 ? 1 : -1); // vuốt sang trái là ảnh sau
        } : undefined}>
        {/* Bấm ảnh để xem phóng to toàn màn hình. */}
        <button type="button" className="shop-gallery-zoom" aria-label="Phóng to ảnh" onClick={() => { zoom.current?.showModal(); setZoomOpen(true); }}>
          <img key={active} className={many ? "shop-gallery-fade" : undefined} src={images[active]} alt={many ? `${name} (ảnh ${active + 1}/${n})` : name} />
        </button>
        {badge}
        {many && (
          <>
            <button type="button" className="shop-gallery-nav prev" aria-label="Ảnh trước" onClick={() => step(-1)}>‹</button>
            <button type="button" className="shop-gallery-nav next" aria-label="Ảnh sau" onClick={() => step(1)}>›</button>
            <span className="shop-gallery-count" aria-hidden="true">{active + 1}/{n}</span>
          </>
        )}
      </div>
      <dialog ref={zoom} className="shop-lightbox" aria-label={`Ảnh ${name}`} onClose={() => setZoomOpen(false)}
        onClick={(e) => { if (e.target === e.currentTarget) zoom.current?.close(); /* bấm nền tối để đóng */ }}
        onKeyDown={many ? (e) => {
          if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
          if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
        } : undefined}>
        <img src={images[active]} alt={many ? `${name} (ảnh ${active + 1}/${n})` : name} />
        <button type="button" className="shop-lightbox-close" aria-label="Đóng ảnh phóng to" onClick={() => zoom.current?.close()}>×</button>
        {many && (
          <>
            <button type="button" className="shop-gallery-nav prev" aria-label="Ảnh trước" onClick={() => step(-1)}>‹</button>
            <button type="button" className="shop-gallery-nav next" aria-label="Ảnh sau" onClick={() => step(1)}>›</button>
            <span className="shop-gallery-count" aria-live="polite">{active + 1}/{n}</span>
          </>
        )}
      </dialog>
      {many && (
        <div className="shop-gallery-thumbs" ref={thumbs} role="group" aria-label="Chọn ảnh">
          {images.map((src, i) => (
            <button type="button" key={src} className={i === active ? "is-active" : undefined} aria-pressed={i === active} aria-label={`Xem ảnh ${i + 1}`} onClick={() => go(i)}>
              <img src={src} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
