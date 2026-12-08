import { useEffect, useRef, useState } from "react";
import { wrapIndex } from "../lib/productGallery";
import { useMediaQuery } from "./useMediaQuery";

/** Thời gian mỗi ảnh khi tự chuyển (ms). */
const AUTOPLAY_MS = 4000;

/**
 * Bộ ảnh trang sản phẩm: ảnh lớn kèm hàng ảnh nhỏ để chọn. Có nút ‹ › trên ảnh lớn, phím ← → khi đang focus bộ ảnh,
 * vuốt ngang trên điện thoại; bấm ảnh lớn để xem phóng to (hộp thoại, Esc để đóng). Chỉ một ảnh thì hiện như ảnh đơn (không có nút, không có hàng ảnh nhỏ).
 * Nhiều ảnh thì tự chuyển như banner; dừng khi rê chuột, focus, chạm, mở ảnh phóng to, tab bị ẩn, khách bấm nút tạm dừng,
 * hoặc máy đặt giảm chuyển động. Chuyển tay thì đếm lại từ đầu.
 */
export function ProductGallery({ images, name, badge }: { images: string[]; name: string; badge?: React.ReactNode }) {
  const [active, setActive] = useState(0);
  const n = images.length;
  const many = n > 1;
  const thumbs = useRef<HTMLDivElement>(null);
  const touchX = useRef<number | null>(null);
  const zoom = useRef<HTMLDialogElement>(null);
  useEffect(() => setActive(0), [images.join("|")]);

  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);
  const [touching, setTouching] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [stopped, setStopped] = useState(false); // khách bấm Tạm dừng
  const [hidden, setHidden] = useState(() => typeof document !== "undefined" && document.hidden);
  useEffect(() => {
    const onVis = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);
  const autoplay = many && !reduceMotion && !stopped;
  const running = autoplay && !hover && !focused && !touching && !zoomOpen && !hidden;
  useEffect(() => {
    if (!running) return;
    const t = window.setTimeout(() => setActive((a) => wrapIndex(a + 1, n)), AUTOPLAY_MS);
    return () => window.clearTimeout(t);
  }, [running, active, n]);

  const go = (i: number) => setActive(wrapIndex(i, n));
  const step = (d: -1 | 1) => setActive((a) => wrapIndex(a + d, n));
  // Giữ ảnh nhỏ đang chọn trong tầm nhìn khi hàng ảnh nhỏ cuộn ngang.
  useEffect(() => {
    // Chỉ cuộn hàng ảnh nhỏ (không dùng scrollIntoView để trang không bị kéo theo).
    const box = thumbs.current;
    const el = box?.children[active] as HTMLElement | undefined;
    if (!box || !el) return;
    const left = el.offsetLeft - box.offsetLeft;
    if (left < box.scrollLeft) box.scrollLeft = left;
    else if (left + el.offsetWidth > box.scrollLeft + box.clientWidth) box.scrollLeft = left + el.offsetWidth - box.clientWidth;
  }, [active]);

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
            {!reduceMotion && (
              <button type="button" className="shop-gallery-play" aria-pressed={stopped} onClick={() => setStopped((v) => !v)}
                aria-label={stopped ? "Cho ảnh tự chuyển" : "Tạm dừng ảnh tự chuyển"} title={stopped ? "Cho ảnh tự chuyển" : "Tạm dừng ảnh tự chuyển"}>
                {stopped ? "▶" : "❚❚"}
              </button>
            )}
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
