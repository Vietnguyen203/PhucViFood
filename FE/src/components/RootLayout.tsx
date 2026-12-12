import { useEffect, useRef } from "react";
import { Outlet, useLocation } from "react-router";
import { CartProvider } from "../context/CartContext";
import { WishlistProvider } from "../context/WishlistContext";
import { useRobotsMeta } from "../lib/seo";
import { safeStorage } from "../lib/storage";
import { noteVisit } from "../lib/visit";
import { CartDrawer } from "./CartDrawer";
import { CookieConsent } from "./CookieConsent";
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

const visitStore = safeStorage();

/**
 * Ghi lượt vào web: lần mở đầu tiên tự đoán nguồn (Google, Facebook, gõ thẳng...), các lần chuyển trang sau chỉ đánh dấu khách còn
 * đang xem. Trang link CTV (/r/...) tự ghi sau khi xác nhận mã nên bỏ qua ở đây.
 */
function VisitTracker() {
  const { pathname, search } = useLocation();
  const first = useRef(true);
  useEffect(() => {
    if (pathname.startsWith("/r/")) return;
    noteVisit(visitStore, { landingPath: `${pathname}${search}`, ...(first.current ? {} : { source: null }) });
    first.current = false;
  }, [pathname, search]);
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
        <VisitTracker />
        <Outlet />
        <MobileTabBar />
        <CartDrawer />
        <CookieConsent />
      </WishlistProvider>
    </CartProvider>
  );
}
