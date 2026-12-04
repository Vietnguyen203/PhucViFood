import { useEffect } from "react";
import { LandingBlocks } from "../components/LandingBlocks";
import { CartProvider } from "../context/CartContext";
import { WishlistProvider } from "../context/WishlistContext";
import type { PublicLandingPage } from "../lib/landing";
import "../home.css";
import "../shop.css";

/** Xem trước landing page đúng giao diện khách thấy (bản đã lưu, kể cả bản nháp). Thẻ sản phẩm cần giỏ hàng và yêu thích nên bọc provider của cửa hàng. */
export default function LandingPreview({ page, onClose }: { page: PublicLandingPage; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="ad-lp-preview" role="dialog" aria-modal="true" aria-label={`Xem trước: ${page.title}`}>
      <header>
        <span><b>Xem trước</b> · bản đã lưu · /landing/{page.slug}</span>
        <button type="button" className="ad-btn" onClick={onClose} autoFocus>Đóng xem trước</button>
      </header>
      <div className="ad-lp-preview-body home-page">
        <CartProvider>
          <WishlistProvider>
            <LandingBlocks title={page.title} blocks={page.blocks} />
          </WishlistProvider>
        </CartProvider>
      </div>
    </div>
  );
}
