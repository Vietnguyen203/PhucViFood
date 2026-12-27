import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useCart } from "../context/CartContext";
import { estimateShipping, MAX_QUANTITY, SHIPPING_ESTIMATE, lineKey, linePrice } from "../lib/cart";
import { formatVnd } from "../lib/money";
import { HomeIcon } from "./Icon";

export const PRODUCT_PLACEHOLDER = "/images/phuc-vi-placeholder.jpg";

/**
 * Hộp thoại giỏ hàng giữa màn hình (thay cho trang /cart): mở khi bấm giỏ, "Thêm vào giỏ" hoặc "Mua ngay".
 * Khách xem lại, đổi số lượng, xóa, rồi "Xác nhận đặt hàng" để sang bước điền thông tin.
 */
export function CartDrawer() {
  const { cart, count, subtotal, setQty, remove, clear, isOpen, closeCart } = useCart();
  const navigate = useNavigate();
  const dialogRef = useRef<HTMLDivElement>(null);
  // Xóa toàn bộ phải bấm xác nhận lần hai (nút nằm sát nút đặt hàng, dễ bấm nhầm).
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    setConfirmClear(false);
    if (!isOpen) return;
    const back = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    // Khóa cuộn trang phía sau khi hộp đang mở.
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeCart(); };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; back?.focus?.(); };
  }, [isOpen, closeCart]);

  if (!isOpen) return null;
  const shipping = estimateShipping(subtotal);
  const remaining = SHIPPING_ESTIMATE.freeThreshold - subtotal;

  return (
    <div className="shop-scope">
      <button className="shop-overlay" aria-label="Đóng giỏ hàng" onClick={closeCart} />
      <div className="shop-cart-dialog" role="dialog" aria-modal="true" aria-labelledby="shop-cart-title" tabIndex={-1} ref={dialogRef}>
        <header>
          <h2 id="shop-cart-title">Giỏ hàng{count > 0 ? ` (${count})` : ""}</h2>
          <button onClick={closeCart} aria-label="Đóng giỏ hàng"><HomeIcon name="close" size={20} /></button>
        </header>

        {cart.lines.length === 0 ? (
          <div className="shop-empty">
            <HomeIcon name="cart" size={40} />
            <p>Giỏ hàng của bạn đang trống.</p>
            <button className="shop-btn primary" onClick={() => { closeCart(); navigate("/products"); }}>Xem sản phẩm</button>
          </div>
        ) : (
          <div className="shop-cart-dialog-body">
            <ul className="shop-lines">
              {cart.lines.map((l) => (
                <li key={lineKey(l)}>
                  <img src={l.imageUrl ?? PRODUCT_PLACEHOLDER} alt="" />
                  <div>
                    <Link className="shop-card-link" to={`/products/${l.slug}`}><strong>{l.name}</strong></Link>
                    {l.variantName && <small className="shop-line-variant">Phân loại: {l.variantName}</small>}
                    {l.unit && <small>{l.unit}</small>}
                    <span>{formatVnd(linePrice(cart, l))}{linePrice(cart, l) < l.price && <> <s>{formatVnd(l.price)}</s></>}</span>
                    <div className="shop-qty" role="group" aria-label={`Số lượng ${l.name}`}>
                      <button onClick={() => setQty(lineKey(l), l.quantity - 1)} aria-label="Giảm số lượng">−</button>
                      <b><span key={l.quantity} className="t-num-in">{l.quantity}</span></b>
                      <button onClick={() => setQty(lineKey(l), l.quantity + 1)} disabled={l.quantity >= MAX_QUANTITY} aria-label="Tăng số lượng">+</button>
                    </div>
                  </div>
                  <div className="shop-line-end">
                    <strong><span key={linePrice(cart, l) * l.quantity} className="t-num-in">{formatVnd(linePrice(cart, l) * l.quantity)}</span></strong>
                    <button onClick={() => remove(lineKey(l))} aria-label={`Xóa ${l.name}`}>Xóa</button>
                  </div>
                </li>
              ))}
            </ul>
            <aside className="shop-cart-dialog-summary">
              <h3>Tóm tắt đơn hàng</h3>
              <dl>
                <div><dt>Tạm tính</dt><dd><span key={subtotal} className="t-num-in">{formatVnd(subtotal)}</span></dd></div>
                <div><dt>Phí giao hàng (tạm tính)</dt><dd>{shipping === 0 ? "Miễn phí" : formatVnd(shipping)}</dd></div>
                <div className="total"><dt>Tổng cộng</dt><dd><span key={subtotal + shipping} className="t-num-in">{formatVnd(subtotal + shipping)}</span></dd></div>
              </dl>
              {remaining > 0 && <p className="shop-hint">Mua thêm {formatVnd(remaining)} để được miễn phí giao hàng.</p>}
              <button className="shop-btn primary" onClick={() => { closeCart(); navigate("/checkout"); }}>Xác nhận đặt hàng</button>
              <button className="shop-btn" onClick={closeCart}>Tiếp tục mua sắm</button>
              {confirmClear ? (
                <div className="shop-cart-confirm" role="alertdialog" aria-labelledby="shop-cart-confirm-text">
                  <p id="shop-cart-confirm-text">Xóa hết {count} sản phẩm khỏi giỏ hàng?</p>
                  <div>
                    <button className="shop-btn danger" onClick={() => { clear(); setConfirmClear(false); }} autoFocus>Xóa hết</button>
                    <button className="shop-btn" onClick={() => setConfirmClear(false)}>Không</button>
                  </div>
                </div>
              ) : (
                <button className="shop-link-btn" onClick={() => setConfirmClear(true)}>Xóa toàn bộ giỏ hàng</button>
              )}
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}
