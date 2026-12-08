import { useEffect, useRef, useState } from "react";
import { wrapIndex } from "../lib/productGallery";

/**
 * Bộ ảnh trang sản phẩm: ảnh lớn kèm hàng ảnh nhỏ để chọn. Có nút ‹ › trên ảnh lớn, phím ← → khi đang focus bộ ảnh,
 * và vuốt ngang trên điện thoại. Chỉ một ảnh thì hiện như ảnh đơn (không có nút, không có hàng ảnh nhỏ).
 */
export function ProductGallery({ images, name, badge }: { images: string[]; name: string; badge?: React.ReactNode }) {
  const [active, setActive] = useState(0);
  const n = images.length;
  const many = n > 1;
  const thumbs = useRef<HTMLDivElement>(null);
  const touchX = useRef<number | null>(null);
  useEffect(() => setActive(0), [images.join("|")]);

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
      onKeyDown={many ? (e) => {
        if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
        if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
      } : undefined}>
      <div className="shop-detail-image"
        onTouchStart={many ? (e) => { touchX.current = e.touches[0].clientX; } : undefined}
        onTouchEnd={many ? (e) => {
          const start = touchX.current; touchX.current = null;
          const dx = start === null ? 0 : e.changedTouches[0].clientX - start;
          if (Math.abs(dx) > 40) step(dx < 0 ? 1 : -1); // vuốt sang trái là ảnh sau
        } : undefined}>
        <img src={images[active]} alt={many ? `${name} (ảnh ${active + 1}/${n})` : name} />
        {badge}
        {many && (
          <>
            <button type="button" className="shop-gallery-nav prev" aria-label="Ảnh trước" onClick={() => step(-1)}>‹</button>
            <button type="button" className="shop-gallery-nav next" aria-label="Ảnh sau" onClick={() => step(1)}>›</button>
            <span className="shop-gallery-count" aria-hidden="true">{active + 1}/{n}</span>
          </>
        )}
      </div>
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
