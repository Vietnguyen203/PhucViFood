import { useEffect, useRef, useState, type ReactNode } from "react";
import { HomeIcon } from "./Icon";

/**
 * Hàng thẻ khách tự vuốt ngang (trang chủ: Set quà, sản phẩm theo danh mục; landing: khối sản phẩm). Mỗi con là một <li>.
 * Số thẻ một khung nhìn và khoảng cách đặt bằng biến CSS `--swipe-cols`, `--swipe-gap` qua `className` (xem `.home-swipe` trong home.css).
 */
/** Hàng thẻ vuốt ngang (bắt dính từng thẻ); nút mũi tên cuộn một khung nhìn, mờ đi khi đã tới đầu/cuối. */
export function ScrollRow({ label, children, className = "", prevLabel = "Xem các mục trước", nextLabel = "Xem các mục tiếp" }: {
  label: string; children: ReactNode; className?: string; prevLabel?: string; nextLabel?: string;
}) {
  const ref = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState({ start: true, end: false });
  const update = () => {
    const el = ref.current;
    if (el) setEdge({ start: el.scrollLeft <= 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
  };
  useEffect(update, [children]);
  const go = (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  return (
    <div className={`home-swipe ${className}`} role="region" aria-label={label}>
      <ul ref={ref} className="home-swipe-row" onScroll={update}>{children}</ul>
      <button type="button" className="home-swipe-btn is-prev" aria-label={prevLabel} disabled={edge.start} onClick={() => go(-1)}><HomeIcon name="arrow" size={18} /></button>
      <button type="button" className="home-swipe-btn is-next" aria-label={nextLabel} disabled={edge.end} onClick={() => go(1)}><HomeIcon name="arrow" size={18} /></button>
    </div>
  );
}
