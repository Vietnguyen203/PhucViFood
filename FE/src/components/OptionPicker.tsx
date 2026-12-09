import { useId } from "react";
import type { ProductOption, ProductVariant } from "../lib/types";
import { isAvailable, toggle, type Selection } from "../lib/variants";

/**
 * Chọn phân loại ở trang sản phẩm (màu, cỡ...): mỗi nhóm một hàng nút, giá trị có ảnh thì hiện ảnh nhỏ.
 * Giá trị không có tổ hợp nào khớp các nhóm đã chọn thì mờ và không bấm được. Bấm lại giá trị đang chọn để bỏ chọn.
 */
export function OptionPicker({ options, variants, selection, onChange, missing }: {
  options: ProductOption[];
  variants: ProductVariant[];
  selection: Selection;
  onChange: (next: Selection) => void;
  /** Nhóm chưa chọn khi khách bấm mua: tô nổi để nhắc. */
  missing: boolean;
}) {
  const base = useId();
  return (
    <div className="shop-options">
      {options.map((g, gi) => {
        const labelId = `${base}-${gi}`;
        const unset = missing && selection[gi] === null;
        return (
          <div className={`shop-option-group${unset ? " is-missing" : ""}`} key={g.name} role="group" aria-labelledby={labelId}>
            <p className="shop-option-label" id={labelId}>
              {g.name}{selection[gi] ? <>: <b>{selection[gi]}</b></> : unset ? <em> (chưa chọn)</em> : null}
            </p>
            <div className="shop-option-values">
              {g.values.map((v) => {
                const on = selection[gi] === v.name;
                const available = on || isAvailable(variants, selection, gi, v.name);
                return (
                  <button
                    key={v.name} type="button" className={`shop-option${on ? " is-on" : ""}${v.imageUrl ? " has-image" : ""}`}
                    aria-pressed={on} disabled={!available} title={available ? v.name : `${v.name} (không có với lựa chọn hiện tại)`}
                    onClick={() => onChange(toggle(selection, gi, v.name))}
                  >
                    {v.imageUrl && <img src={v.imageUrl} alt="" loading="lazy" />}
                    <span>{v.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
