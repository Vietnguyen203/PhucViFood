import { Link } from "react-router";
import type { ComboItem } from "../lib/combo";
import { PRODUCT_PLACEHOLDER } from "./CartDrawer";

/** Danh sách món trong combo / set quà. Món còn bán thì dẫn tới trang sản phẩm; món đã ngừng bán chỉ hiện tên. */
export function ComboContents({ items, title = "Set gồm", compact = false }: { items: ComboItem[]; title?: string; compact?: boolean }) {
  if (!items.length) return null;
  return (
    <section className={`combo-contents${compact ? " is-compact" : ""}`}>
      <h2>{title}</h2>
      <ul>
        {items.map((i) => {
          const body = (
            <>
              {!compact && <img src={i.imageUrl ?? PRODUCT_PLACEHOLDER} alt="" loading="lazy" />}
              <span><b>{i.quantity} ×</b> {i.name}{i.unit ? <small> ({i.unit})</small> : null}</span>
            </>
          );
          return <li key={i.productId}>{i.slug ? <Link to={`/products/${encodeURIComponent(i.slug)}`}>{body}</Link> : <div>{body}</div>}</li>;
        })}
      </ul>
    </section>
  );
}
