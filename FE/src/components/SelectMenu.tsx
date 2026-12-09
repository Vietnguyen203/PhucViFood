import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { HomeIcon } from "./Icon";

export interface SelectOption { value: string; label: string }

/**
 * Ô chọn xổ xuống thay cho <select> của trình duyệt (danh sách có hoạt ảnh, đánh dấu mục đang chọn).
 * Theo mẫu listbox: phím ↑ ↓ Home End để đi, Enter/Space để chọn, Esc hoặc Tab để đóng; bấm ra ngoài cũng đóng.
 */
export function SelectMenu({ label, value, options, onChange }: {
  label: string; value: string; options: SelectOption[]; onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const selectedIndex = Math.max(0, options.findIndex((o) => o.value === value));
  const current = options[selectedIndex];

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown, { passive: true });
    list.current?.focus();
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("touchstart", onDown); };
  }, [open]);

  const show = (index = selectedIndex) => { setActive(index); setOpen(true); };
  const close = (refocus = true) => { setOpen(false); if (refocus) button.current?.focus(); };
  const pick = (index: number) => { const o = options[index]; if (o && o.value !== value) onChange(o.value); close(); };

  const onButtonKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); show(); }
  };
  const onListKey = (e: KeyboardEvent) => {
    const last = options.length - 1;
    const move: Record<string, number> = { ArrowDown: Math.min(active + 1, last), ArrowUp: Math.max(active - 1, 0), Home: 0, End: last };
    if (e.key in move) { e.preventDefault(); setActive(move[e.key]); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(active); }
    else if (e.key === "Escape") { e.preventDefault(); close(); }
    else if (e.key === "Tab") close(false);
  };

  return (
    <div className={`select-menu${open ? " is-open" : ""}`} ref={box}>
      <span className="select-menu-label" id={`${id}-label`}>{label}</span>
      <button ref={button} type="button" className="select-menu-button" aria-haspopup="listbox" aria-expanded={open}
        aria-labelledby={`${id}-label ${id}-value`} onClick={() => (open ? close() : show())} onKeyDown={onButtonKey}>
        <span id={`${id}-value`}>{current?.label}</span>
        <HomeIcon name="chevron" size={16} />
      </button>
      <ul ref={list} className="select-menu-list" role="listbox" tabIndex={-1} aria-labelledby={`${id}-label`}
        aria-activedescendant={open ? `${id}-${active}` : undefined} onKeyDown={onListKey} inert={!open}>
        {options.map((o, i) => (
          <li key={o.value || "all"} id={`${id}-${i}`} role="option" aria-selected={i === selectedIndex}
            className={i === active ? "is-active" : undefined} onMouseEnter={() => setActive(i)} onClick={() => pick(i)}>
            <span>{o.label}</span>
            {i === selectedIndex && <HomeIcon name="check" size={16} />}
          </li>
        ))}
      </ul>
    </div>
  );
}
