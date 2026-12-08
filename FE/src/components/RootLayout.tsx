import { useEffect } from "react";
import { Outlet, useLocation } from "react-router";
import { CartProvider } from "../context/CartContext";
import { WishlistProvider } from "../context/WishlistContext";
import { useRobotsMeta } from "../lib/seo";
import { CartDrawer } from "./CartDrawer";
import { MobileTabBar } from "./MobileTabBar";
import "../shop.css";

/** Chuyển trang thì cuộn lên đầu, trừ khi đường dẫn có neo (#...) để trình duyệt tự cuộn tới đúng mục. */
function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      document.getElementById(hash.slice(1))?.scrollIntoView();
      return;
    }
    window.scrollTo(0, 0);
  }, [pathname, hash]);
  return null;
}

/** Khung chung của mọi trang: giỏ hàng (dùng được ở mọi trang), ngăn kéo giỏ hàng, thanh điều hướng dưới cùng trên điện thoại. */
export default function RootLayout() {
  useRobotsMeta();
  // Giao diện cửa hàng thiết kế cho màn ~1280px (chữ 7-14px): màn lớn hơn thì phóng to theo bậc (xem cuối shop.css).
  // Chỉ cửa hàng; khu quản trị và khu CTV không dùng RootLayout nên không bị phóng.
  useEffect(() => {
    document.body.classList.add("store-scale");
    return () => document.body.classList.remove("store-scale");
  }, []);
  return (
    <CartProvider>
      <WishlistProvider>
        <a
          className="skip-link" href="#main-content"
          onClick={(e) => { e.preventDefault(); const m = document.querySelector("main"); if (m) { m.setAttribute("tabindex", "-1"); m.focus(); m.scrollIntoView(); } }}
        >
          Bỏ qua tới nội dung chính
        </a>
        <ScrollToTop />
        <Outlet />
        <MobileTabBar />
        <CartDrawer />
      </WishlistProvider>
    </CartProvider>
  );
}
