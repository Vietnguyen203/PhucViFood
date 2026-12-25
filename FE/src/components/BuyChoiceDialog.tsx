import { useEffect, useRef, type ReactNode } from "react";
import { HomeIcon } from "./Icon";
import { PRODUCT_PLACEHOLDER } from "./CartDrawer";

/**
 * Hộp chọn nhỏ khi bấm "Thêm vào giỏ"/"Mua ngay" ở sản phẩm có phân loại hoặc mua nhiều giảm: khách chọn vị, số lượng rồi xác nhận.
 * Điện thoại: trượt lên từ đáy; màn rộng: hộp nhỏ giữa màn hình (shop.css). Esc hoặc bấm nền để đóng.
 */
export function BuyChoiceDialog({ title, imageUrl, price, onClose, onConfirm, children }: {
  title: string; imageUrl: string | null; price: string; onClose: () => void; onConfirm: () => void; children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); back?.focus?.(); };
  }, [onClose]);
  return (
    <div className="shop-scope">
      <button className="shop-overlay" aria-label="Đóng" onClick={onClose} />
      <div className="shop-choice" role="dialog" aria-modal="true" aria-labelledby="shop-choice-title" tabIndex={-1} ref={ref}>
        <header>
          <img src={imageUrl ?? PRODUCT_PLACEHOLDER} alt="" />
          <div>
            <h2 id="shop-choice-title">{title}</h2>
            <strong aria-live="polite">{price}</strong>
          </div>
          <button type="button" onClick={onClose} aria-label="Đóng"><HomeIcon name="close" size={20} /></button>
        </header>
        <div className="shop-choice-body">{children}</div>
        <footer><button type="button" className="shop-btn primary" onClick={onConfirm}>Xác nhận</button></footer>
      </div>
    </div>
  );
}
