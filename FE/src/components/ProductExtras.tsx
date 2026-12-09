import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useCart } from "../context/CartContext";
import { comboSummary } from "../lib/combo";
import { formatVnd } from "../lib/money";
import { canBuy, useStockTracking } from "../lib/stockTracking";
import type { Product } from "../lib/types";
import { hasOptions, hasPriceRange } from "../lib/variants";
import { PRODUCT_PLACEHOLDER } from "./CartDrawer";
import { HomeIcon } from "./Icon";

/** Một dòng gọn: ảnh nhỏ, tên, (tóm tắt combo), giá; nút thêm giỏ riêng (không lồng trong link). */
function MiniRow({ product, note }: { product: Product; note?: string }) {
  const { add } = useCart();
  const navigate = useNavigate();
  const [added, setAdded] = useState(false);
  const available = canBuy(product.inStock, useStockTracking());
  const to = `/products/${encodeURIComponent(product.slug)}`;
  return (
    <li className="shop-mini-row">
      <Link to={to} className="shop-mini-link">
        <img src={product.imageUrl ?? PRODUCT_PLACEHOLDER} alt="" loading="lazy" />
        <span className="shop-mini-text">
          <b>{product.name}</b>
          {note && <small>{note}</small>}
          <span className="shop-mini-price">
            <strong>{hasPriceRange(product) && "Từ "}{formatVnd(product.price)}</strong>
            {product.originalPrice !== null && product.originalPrice > product.price && <del>{formatVnd(product.originalPrice)}</del>}
          </span>
        </span>
      </Link>
      <button type="button" className={`shop-mini-add${added ? " is-added" : ""}`} disabled={!available}
        aria-label={!available ? `${product.name} đã hết hàng` : hasOptions(product) ? `Chọn phân loại ${product.name}` : `Thêm ${product.name} vào giỏ`} title={!available ? "Hết hàng" : hasOptions(product) ? "Chọn phân loại" : "Thêm vào giỏ"}
        onClick={() => { if (hasOptions(product)) navigate(to); else if (add(product)) { setAdded(true); window.setTimeout(() => setAdded(false), 1600); } }}>
        <HomeIcon name={added ? "check" : "cart"} size={17} />
      </button>
      <span className="sr-only" role="status">{added ? `Đã thêm ${product.name} vào giỏ` : ""}</span>
    </li>
  );
}

/**
 * Khối gọn ở cột phải trang sản phẩm (dưới cam kết): "Mua theo combo" khi sản phẩm nằm trong combo,
 * hoặc vài gợi ý khi không có. Không có gì để hiện thì ẩn.
 */
export function ProductAside({ title, products, combos }: { title: string; products: Product[]; combos?: boolean }) {
  if (!products.length) return null;
  return (
    <section className="shop-aside" aria-labelledby="product-aside-title">
      <h2 id="product-aside-title">{title}</h2>
      <ul>
        {products.map((p) => <MiniRow key={p.id} product={p} note={combos ? comboSummary(p.comboItems ?? []) : p.unit ?? undefined} />)}
      </ul>
    </section>
  );
}
