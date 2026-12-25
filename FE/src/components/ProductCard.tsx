import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useCart } from "../context/CartContext";
import { useWishlist } from "../context/WishlistContext";
import { formatDiscount, formatVnd } from "../lib/money";
import { canBuy, useStockTracking } from "../lib/stockTracking";
import type { Product } from "../lib/types";
import { hasOptions, hasPriceRange } from "../lib/variants";
import { PRODUCT_PLACEHOLDER } from "./CartDrawer";
import { HomeIcon } from "./Icon";
import { OfferBadge } from "./OfferBadge";
import { hasOffer } from "../lib/quantityDiscount";

/** Thời gian nút hiện "Đã thêm" sau khi bấm thêm vào giỏ. */
const ADDED_MS = 1600;

/** Thẻ sản phẩm dùng ở trang chủ, tìm kiếm và gợi ý. Ảnh và tên dẫn tới trang chi tiết. */
export function ProductCard({ product }: { product: Product }) {
  const { add } = useCart();
  const navigate = useNavigate();
  const wish = useWishlist();
  const liked = wish.has(product.id);
  const [added, setAdded] = useState(false);
  useEffect(() => {
    if (!added) return;
    const t = window.setTimeout(() => setAdded(false), ADDED_MS);
    return () => window.clearTimeout(t);
  }, [added]);
  const available = canBuy(product.inStock, useStockTracking());
  const to = `/products/${encodeURIComponent(product.slug)}`;
  const onSale = available && product.discountPercent > 0;
  // Sản phẩm có phân loại (màu, cỡ...) phải chọn ở trang chi tiết trước khi thêm vào giỏ.
  const pick = hasOptions(product);
  return (
    <article className={`home-product-card${available ? "" : " is-sold-out"}`}>
      <div className="home-product-image">
        <Link to={to} aria-label={product.name}>
          <img src={product.imageUrl ?? PRODUCT_PLACEHOLDER} alt={product.name} loading="lazy" />
        </Link>
        {!available ? <span className="home-product-badge sold-out">Hết hàng</span> : onSale ? <span className="home-product-badge sale">{formatDiscount(product.discountPercent)}</span> : null}
        {available && hasOffer(product) && <OfferBadge multiBuy={!!product.quantityDiscounts?.length} />}
        <button className={liked ? "liked" : ""} aria-pressed={liked} aria-label={liked ? "Bỏ khỏi yêu thích" : "Thêm vào yêu thích"} onClick={() => wish.toggle({ productId: product.id, slug: product.slug })}>
          <HomeIcon name="heart" size={17} />
        </button>
      </div>
      <div className="home-product-info">
        <h3><Link className="shop-card-link" to={to}>{product.name}</Link></h3>
        {product.unit && <small className="home-product-unit">{product.unit}</small>}
        <div className="home-price">
          <strong>{hasPriceRange(product) && <small className="home-price-from">Từ </small>}{formatVnd(product.price)}</strong>
          {product.originalPrice !== null && product.originalPrice > product.price && <del>{formatVnd(product.originalPrice)}</del>}
        </div>
        <button className={added ? "is-added" : ""} disabled={!available} onClick={() => { if (pick) navigate(to); else if (add(product)) setAdded(true); }}>
          {!available ? "Hết hàng" : pick ? <>Chọn phân loại <HomeIcon name="arrow" size={16} /></> : added ? <>Đã thêm <HomeIcon name="check" size={16} /></> : <>Thêm vào giỏ <HomeIcon name="cart" size={16} /></>}
        </button>
        <span className="sr-only" role="status">{added ? `Đã thêm ${product.name} vào giỏ` : ""}</span>
      </div>
    </article>
  );
}
