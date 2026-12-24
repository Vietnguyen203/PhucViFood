import { useEffect, useRef, useState, type ReactNode } from "react";
import { DRAG_THRESHOLD, nearestIndex } from "../lib/swipeRow";
import { useMediaQuery } from "./useMediaQuery";

/**
 * Hàng thẻ vuốt ngang (bố cục do CSS của `className` quyết định; trên máy tính có thể vẫn là lưới).
 * Thêm hai thứ cho hàng cuộn ngang: kéo bằng chuột (vuốt trên cảm ứng đã có sẵn) và chấm vị trí bên dưới,
 * bấm chấm để tới thẻ đó. Chấm chỉ hiện khi hàng thật sự cuộn được.
 */
export function SwipeRow({ className, label, children }: { className: string; label: string; children: ReactNode }) {
  const row = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(0);
  const [active, setActive] = useState(0);
  const [scrollable, setScrollable] = useState(false);
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");

  const offsets = () => {
    const el = row.current;
    if (!el) return [];
    const items = [...el.children] as HTMLElement[];
    const base = items[0]?.offsetLeft ?? 0;
    return items.map((c) => c.offsetLeft - base);
  };
  const goTo = (i: number) => {
    const x = offsets()[i];
    if (x !== undefined) row.current?.scrollTo({ left: x, behavior: reduceMotion ? "auto" : "smooth" });
  };

  // Đếm thẻ, biết hàng có cuộn được không (đổi cỡ màn hình, dữ liệu tải xong).
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const measure = () => {
      setCount(el.children.length);
      setScrollable(el.scrollWidth > el.clientWidth + 1);
      setActive(nearestIndex(offsets(), el.scrollLeft));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const mo = new MutationObserver(measure);
    mo.observe(el, { childList: true });
    return () => { ro.disconnect(); mo.disconnect(); };
  }, []);

  // Kéo bằng chuột: tắt hút thẻ trong lúc kéo, thả ra thì hút về thẻ gần nhất; đã kéo thì không tính là bấm.
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || e.button !== 0 || !scrollable) return;
    drag.current = { x: e.clientX, left: e.currentTarget.scrollLeft, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) < DRAG_THRESHOLD) return;
    if (!d.moved) {
      d.moved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      e.currentTarget.classList.add("is-dragging");
    }
    e.currentTarget.scrollLeft = d.left - dx;
  };
  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    const el = e.currentTarget;
    el.classList.remove("is-dragging");
    // Chặn cú bấm sinh ra ngay sau khi thả chuột.
    el.addEventListener("click", (ev) => { ev.preventDefault(); ev.stopPropagation(); }, { capture: true, once: true });
    window.setTimeout(() => goTo(nearestIndex(offsets(), el.scrollLeft)), 0);
  };

  return (
    <>
      <div ref={row} className={`${className} swipe-row`}
        onScroll={(e) => setActive(nearestIndex(offsets(), e.currentTarget.scrollLeft))}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerCancel={endDrag}>
        {children}
      </div>
      {scrollable && count > 1 && (
        <div className="swipe-dots" role="group" aria-label={label}>
          {Array.from({ length: count }, (_, i) => (
            <button type="button" key={i} className={i === active ? "is-active" : undefined}
              aria-label={`Xem thẻ ${i + 1}/${count}`} aria-current={i === active ? "true" : undefined} onClick={() => goTo(i)} />
          ))}
        </div>
      )}
    </>
  );
}
