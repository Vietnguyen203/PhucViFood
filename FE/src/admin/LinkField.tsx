import { Fragment, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { fetchCategories, fetchProducts } from "../lib/catalog";
import { buildLinkOptions, describeLink, filterLinkOptions, STATIC_LINKS, type LinkOption } from "../lib/admin/linkOptions";
import type { AdminLandingPage } from "../lib/admin/types";
import { fetchArticles } from "../lib/news";
import { useAdmin } from "./AdminContext";

/** Danh sách dùng lại giữa các ô trong cùng trang; tải lại sau chừng này ms (vừa tạo danh mục, landing mới vẫn thấy). */
const CACHE_MS = 60_000;
let cache: { at: number; options: Promise<LinkOption[]> } | null = null;

/** Trang có sẵn để chọn: trang cố định có ngay, phần lấy từ máy chủ (danh mục, sản phẩm, bài viết, landing) thêm vào khi tải xong. */
function useLinkOptions(): LinkOption[] {
  const { adm } = useAdmin();
  const [options, setOptions] = useState<LinkOption[]>(STATIC_LINKS);
  useEffect(() => {
    if (!cache || Date.now() - cache.at > CACHE_MS) {
      // Phần nào lỗi thì bỏ phần đó, các phần khác vẫn hiện.
      const safe = <T,>(p: Promise<T[]>) => p.catch(() => [] as T[]);
      cache = {
        at: Date.now(),
        options: Promise.all([
          safe(fetchCategories()),
          safe(fetchProducts({ pageSize: 100, sort: "name" }).then((r) => r.items)),
          safe(fetchArticles()),
          safe(adm<AdminLandingPage[]>("/landing-pages?page=1&pageSize=100&sort=-createdAt").then((r) => r.data)),
        ]).then(([categories, products, articles, landings]) => buildLinkOptions({ categories, products, articles, landings })),
      };
    }
    let live = true;
    void cache.options.then((o) => { if (live) setOptions(o); });
    return () => { live = false; };
  }, [adm]);
  return options;
}

/**
 * Ô đích bấm dạng combobox: gõ để lọc trang có sẵn (không dấu cũng được) rồi chọn, hoặc gõ/dán thẳng link http(s), tel:.
 * Bàn phím: ↓ ↑ đi trong danh sách, Enter chọn, Esc đóng. Dưới ô ghi đích đang chọn là trang nào.
 */
export function LinkField({ label, value, onChange, error, placeholder = "Chọn trang hoặc dán link", allowTel = true }: {
  label: string; value: string; onChange: (v: string) => void; error?: string; placeholder?: string;
  /** Ô nhận được tel:số (nút gọi hotline); banner, lối tắt thì không. */
  allowTel?: boolean;
}) {
  const all = useLinkOptions();
  const options = useMemo(() => (allowTel ? all : all.filter((o) => !o.value.startsWith("tel:"))), [all, allowTel]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const shown = useMemo(() => filterLinkOptions(options, value), [options, value]);
  const note = describeLink(value, options);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown, { passive: true });
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("touchstart", onDown); };
  }, [open]);
  // Giữ mục đang chọn bằng phím trong tầm nhìn của danh sách.
  useEffect(() => { if (open && active >= 0) list.current?.querySelector(`#${CSS.escape(`${id}-${active}`)}`)?.scrollIntoView({ block: "nearest" }); }, [open, active, id]);

  const pick = (o: LinkOption) => { onChange(o.value); setOpen(false); setActive(-1); };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) { setOpen(true); setActive(0); return; }
      const last = shown.length - 1;
      setActive((a) => (e.key === "ArrowDown" ? Math.min(a + 1, last) : Math.max(a - 1, 0)));
    } else if (e.key === "Enter") {
      e.preventDefault(); // Enter trong ô không gửi cả form
      if (open && shown[active]) pick(shown[active]);
    } else if (e.key === "Escape" && open) {
      e.preventDefault(); setOpen(false);
    } else if (e.key === "Tab") setOpen(false);
  };

  let lastGroup = "";
  return (
    <div className={`ad-field ad-link-field${error ? " invalid" : ""}`} ref={box}>
      <label htmlFor={`${id}-input`}>{label}</label>
      <div className="ad-link-box">
        <input id={`${id}-input`} role="combobox" aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list"
          aria-activedescendant={open && active >= 0 ? `${id}-${active}` : undefined} aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-note`} autoComplete="off" spellCheck={false} maxLength={300} value={value} placeholder={placeholder}
          onChange={(e) => { onChange(e.target.value); setOpen(true); setActive(-1); }}
          onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onKeyDown={onKey} />
        {open && (
          <ul ref={list} id={`${id}-list`} role="listbox" aria-label={label} className="ad-link-list">
            {shown.length === 0 && <li className="ad-link-empty" role="presentation">Không có trang nào khớp. Vẫn dùng được link bạn gõ.</li>}
            {shown.map((o, i) => {
              const head = o.group !== lastGroup;
              lastGroup = o.group;
              return (
                <Fragment key={o.value}>
                  {head && <li className="ad-link-group" role="presentation">{o.group}</li>}
                  <li id={`${id}-${i}`} role="option" aria-selected={o.value === value} className={i === active ? "is-active" : undefined}
                    onMouseEnter={() => setActive(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(o)}>
                    <span>{o.label}</span>
                    <small>{o.value}</small>
                  </li>
                </Fragment>
              );
            })}
          </ul>
        )}
      </div>
      <small id={`${id}-note`}>{error ? null : note}</small>
      {error && <em role="alert">{error}</em>}
    </div>
  );
}
