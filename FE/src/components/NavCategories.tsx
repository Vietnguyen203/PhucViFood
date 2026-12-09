import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router";
import { describeError } from "../lib/api";
import { fetchCategories } from "../lib/catalog";
import { useAsync } from "../lib/useAsync";
import { PRODUCT_PLACEHOLDER } from "./CartDrawer";
import { HomeIcon } from "./Icon";

/** Màn rộng có chuột: rê vào là mở (khớp mốc 900px của menu ngang trong home.css). */
const HOVER_QUERY = "(hover: hover) and (min-width: 900px)";
/** Trễ khi rời chuột để kịp đưa chuột xuống bảng mà không bị đóng. */
const CLOSE_DELAY = 160;

/**
 * Mục "Danh mục" trên menu: bấm (hoặc rê chuột ở màn rộng) thì xổ ra danh sách danh mục, kèm "Xem tất cả sản phẩm".
 * Màn rộng: bảng nổi dưới menu. Menu điện thoại: mở ngay bên dưới mục. Esc hoặc bấm ra ngoài thì đóng.
 * Danh mục chỉ tải khi mở lần đầu (hoặc khi menu điện thoại vừa mở: `prefetch`).
 */
export function NavCategories({ onNavigate, prefetch = false }: { onNavigate: () => void; prefetch?: boolean }) {
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const id = useId();
  const want = used || prefetch;
  const cats = useAsync((signal) => (want ? fetchCategories(signal) : Promise.resolve(null)), [want]);

  useEffect(() => { if (open) setUsed(true); }, [open]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); trigger.current?.focus(); } };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown, { passive: true });
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const hoverable = () => typeof window !== "undefined" && !!window.matchMedia?.(HOVER_QUERY).matches;
  const enter = () => { if (!hoverable()) return; window.clearTimeout(timer.current); setUsed(true); setOpen(true); };
  const leave = () => { if (!hoverable()) return; window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setOpen(false), CLOSE_DELAY); };
  const go = () => { setOpen(false); onNavigate(); };

  const list = cats.data ?? [];
  return (
    <div className={`home-nav-dropdown${open ? " is-open" : ""}`} ref={box} onMouseEnter={enter} onMouseLeave={leave}>
      <button ref={trigger} type="button" className="home-nav-trigger" aria-expanded={open} aria-controls={id}
        onClick={() => setOpen((o) => !o)} onFocus={() => setUsed(true)}>
        Danh mục <HomeIcon name="chevron" size={16} />
      </button>
      {open && (
        <div id={id} className="home-nav-panel">
          {cats.loading && !cats.data && <p className="home-nav-panel-note" role="status">Đang tải danh mục...</p>}
          {!!cats.error && (
            <p className="home-nav-panel-note" role="alert">{describeError(cats.error)} <button type="button" className="shop-link-btn" onClick={cats.reload}>Thử lại</button></p>
          )}
          {cats.data && list.length === 0 && <p className="home-nav-panel-note">Chưa có danh mục nào.</p>}
          {list.length > 0 && (
            <ul>
              {list.map((c) => (
                <li key={c.id}>
                  <Link to={`/categories/${encodeURIComponent(c.slug)}`} onClick={go}>
                    <img src={c.imageUrl ?? PRODUCT_PLACEHOLDER} alt="" loading="lazy" />
                    <span>{c.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link className="home-nav-panel-all" to="/products" onClick={go}>Xem tất cả sản phẩm <HomeIcon name="arrow" size={15} /></Link>
        </div>
      )}
    </div>
  );
}
