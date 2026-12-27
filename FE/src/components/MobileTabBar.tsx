import { Link, useLocation } from "react-router";
import { useCart } from "../context/CartContext";
import { useWishlist } from "../context/WishlistContext";
import { returnState, signedInTo } from "../lib/account";
import { activeMobileTab, hidesMobileTabBar, type MobileTab } from "../lib/mobileNav";
import { authStorage } from "../lib/storage";
import { HomeIcon, type HomeIconName } from "./Icon";

const countLabel = (n: number) => (n > 99 ? "99+" : String(n));

/**
 * Thanh điều hướng dưới cùng màn hình, chỉ trên điện thoại (CSS ẩn từ 768px): Trang chủ, Sản phẩm, Yêu thích,
 * Giỏ hàng (mở hộp thoại giỏ), Tài khoản. Đầu trang điện thoại vì thế chỉ còn logo, tìm kiếm, chuông và menu.
 * Ô trống phía trước giữ chỗ để thanh không che chân trang.
 */
export function MobileTabBar() {
  const location = useLocation();
  const { pathname, hash } = location;
  const { count, openCart } = useCart();
  const { count: wishCount } = useWishlist();
  if (hidesMobileTabBar(pathname)) return null;
  const active = activeMobileTab(pathname, hash);
  const account = signedInTo(authStorage());

  const item = (tab: MobileTab, icon: HomeIconName, label: string, badge = 0) => (
    <>
      <span className="mobile-tab-icon">
        <HomeIcon name={icon} size={22} />
        {badge > 0 && <span key={badge} className="mobile-tab-badge t-badge-pop" aria-hidden="true">{countLabel(badge)}</span>}
      </span>
      <span>{label}</span>
      {tab === active && <span className="sr-only">(đang xem)</span>}
    </>
  );
  const cls = (tab: MobileTab) => `mobile-tab${tab === active ? " is-active" : ""}`;

  return (
    <>
      <div className="mobile-tabbar-space" aria-hidden="true" />
      <nav className="mobile-tabbar" aria-label="Điều hướng nhanh">
        <Link className={cls("home")} to="/" aria-current={active === "home" ? "page" : undefined}>{item("home", "home", "Trang chủ")}</Link>
        <Link className={cls("categories")} to="/products" aria-current={active === "categories" ? "page" : undefined}>{item("categories", "grid", "Sản phẩm")}</Link>
        <Link className={cls("wishlist")} to="/wishlist" aria-current={active === "wishlist" ? "page" : undefined}
          aria-label={`Yêu thích, ${wishCount} sản phẩm`}>{item("wishlist", "heart", "Yêu thích", wishCount)}</Link>
        <button type="button" className={cls("cart")} onClick={openCart} aria-label={`Giỏ hàng, ${count} sản phẩm`}>{item("cart", "cart", "Giỏ hàng", count)}</button>
        <Link className={cls("account")} to={account ?? "/login"} state={account ? undefined : returnState(location)} aria-current={active === "account" ? "page" : undefined}>
          {item("account", "user", account ? "Tài khoản" : "Đăng nhập")}
        </Link>
      </nav>
    </>
  );
}
