import { useEffect, useRef, useState } from "react";
import { isoToVnDate, maskVnDate, vnDateToIso } from "../lib/dates";
import { AdIcon } from "./icons";

interface DateFieldProps {
  /** Ngày đang chọn dạng YYYY-MM-DD, hoặc chuỗi rỗng. */
  value: string;
  onChange: (iso: string) => void;
  min?: string;
  max?: string;
  required?: boolean;
  id?: string;
  "aria-label"?: string;
}

/**
 * Ô chọn ngày luôn hiện dd/mm/yyyy (ô ngày gốc của trình duyệt đổi định dạng theo ngôn ngữ máy, có máy hiện mm/dd/yyyy).
 * Gõ số thì tự chèn "/"; nút lịch bên phải mở bảng chọn ngày của trình duyệt. Giá trị trả ra vẫn là YYYY-MM-DD.
 */
export function DateField({ value, onChange, min, max, required, id, "aria-label": ariaLabel }: DateFieldProps) {
  const [text, setText] = useState(() => isoToVnDate(value));
  const native = useRef<HTMLInputElement>(null);

  // Giá trị đổi từ bên ngoài (đặt lại bộ lọc, chọn trên lịch) thì cập nhật chữ, trừ khi chữ đang gõ đã khớp.
  useEffect(() => {
    setText((t) => (vnDateToIso(t) === value || (value === "" && t === "") ? t : isoToVnDate(value)));
  }, [value]);

  const iso = vnDateToIso(text);
  const invalid = text !== "" && (!iso || (!!min && iso < min) || (!!max && iso > max));

  function type(raw: string) {
    const next = maskVnDate(raw);
    setText(next);
    if (next === "") onChange("");
    else {
      const v = vnDateToIso(next);
      if (v && (!min || v >= min) && (!max || v <= max)) onChange(v);
    }
  }

  function openPicker() {
    const el = native.current;
    if (!el) return;
    try { el.showPicker(); } catch { el.focus(); }
  }

  return (
    <span className="ad-datefield">
      <input
        id={id} type="text" className="ad-datefield-text" inputMode="numeric" autoComplete="off" placeholder="dd/mm/yyyy" maxLength={10}
        value={text} required={required} aria-label={ariaLabel} aria-invalid={invalid || undefined}
        onChange={(e) => type(e.target.value)}
        onBlur={() => { if (invalid) setText(isoToVnDate(value)); }}
      />
      <button type="button" className="ad-datefield-btn" aria-label="Mở lịch chọn ngày" onClick={openPicker}>
        <AdIcon name="calendar" size={17} />
      </button>
      <input
        ref={native} type="date" className="ad-datefield-native" tabIndex={-1} aria-hidden="true"
        value={value} min={min} max={max} onChange={(e) => { onChange(e.target.value); setText(isoToVnDate(e.target.value)); }}
      />
    </span>
  );
}
