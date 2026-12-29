import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router";
import { returnState, signedInTo } from "../lib/account";
import { SHIPPING_ESTIMATE } from "../lib/cart";
import { CustomerToasts } from "./CustomerToasts";
import { formatVnd } from "../lib/money";
import { authStorage } from "../lib/storage";
import { useCart } from "../context/CartContext";
import { useWishlist } from "../context/WishlistContext";
import { customerAuth } from "../lib/customerAuth";
import { useEventPage } from "../lib/stockTracking";
import { CustomerBell, GuestBell } from "./CustomerBell";
import { HomeIcon } from "./Icon";
import { NavCategories } from "./NavCategories";
import { SearchBox } from "./SearchBox";
/** Ánh sáng lướt qua logo chỉ chạy lần đầu mở web; mỗi trang dựng lại đầu trang nên phải nhớ ngoài component. */
let logoShone = false;

export function HomeHeader() {
  const [open, setOpen] = useState(false);
  const [shine, setShine] = useState(false);
  useEffect(() => { if (!logoShone) { logoShone = true; setShine(true); } }, []);
  // Menu điện thoại vừa mở lần đầu thì tải sẵn danh mục (mục Danh mục mở ra là có ngay); đầu trang có ở mọi trang nên không tải thừa.
  const [menuUsed, setMenuUsed] = useState(false);
  useEffect(() => { if (open) setMenuUsed(true); }, [open]);
  // Menu điện thoại đang mở: khóa cuộn trang phía sau, Esc để đóng.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [open]);
  const [searching, setSearching] = useState(false);
  // Cuộn xuống thì đầu trang thu gọn và có bóng; có khoảng đệm (bật ở 40px, tắt dưới 8px) để không nhấp nháy quanh mốc.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled((was) => (was ? window.scrollY > 8 : window.scrollY > 40));
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const { count, openCart } = useCart();
  const { count: wishCount } = useWishlist();
  const account = signedInTo(authStorage());
  // Chưa đăng nhập: liên kết đăng nhập mang theo trang đang xem để đăng nhập xong quay lại đúng trang này.
  const loginState = returnState(useLocation());
  // Chuông cho khách mua hàng: có phiên khách là hiện, kể cả khi trình duyệt đang đăng nhập thêm admin hoặc CTV.
  const customer = customerAuth.session();
  // Mục Sự kiện (mang tên landing page, vd "Quà Tết"): landing page đang hiện vừa lưu gần nhất; không có trang nào đang hiện thì ẩn (Tin tức vẫn ở chân trang).
  const eventPage = useEventPage();

  return (
    <>
      <div className="home-topbar">
        <span>Miễn phí giao hàng cho đơn từ {formatVnd(SHIPPING_ESTIMATE.freeThreshold)}</span>
        <span>Hotline: 0868 506 166</span>
      </div>
      <header className={`home-header${scrolled ? " is-scrolled" : ""}`}>
        <Link className={`home-logo${shine ? " is-shine" : ""}`} to="/">
          <img src="/images/phuc-vi-chef.png" alt="Phúc Vị Foods" />
        </Link>
        <nav className={open ? "open" : ""}>
          <button className="home-nav-close" onClick={() => setOpen(false)} aria-label="Đóng menu">
            <HomeIcon name="close" />
          </button>
          {/* Chỉ trong menu điện thoại (ẩn ở màn rộng): logo đầu menu. */}
          <Link className="home-nav-extra home-nav-logo" to="/" onClick={() => setOpen(false)} aria-label="Phúc Vị Foods, về trang chủ">
            <img src="/images/phuc-vi-logo.png" alt="" />
          </Link>
          <NavCategories onNavigate={() => setOpen(false)} prefetch={menuUsed} />
          <Link to="/products" onClick={() => setOpen(false)}>
            Sản phẩm
          </Link>
          <Link to="/info/about" onClick={() => setOpen(false)}>
            Về Phúc Vị
          </Link>
          {eventPage && (
            <Link className="nav-event" to={`/landing/${eventPage.slug}`} onClick={() => setOpen(false)} title={eventPage.title}>
              {eventPage.title || "Sự kiện"}
            </Link>
          )}
          <Link className="partner-nav-link" to="/affiliate" onClick={() => setOpen(false)}>
            Cộng tác viên
          </Link>
          {/* Phần thêm của menu điện thoại: tài khoản, gọi hotline, đăng ký CTV. */}
          <div className="home-nav-extra">
            <Link className="home-nav-row" to={account ?? "/login"} state={account ? undefined : loginState} onClick={() => setOpen(false)}>
              <HomeIcon name="user" size={18} /> {account ? "Tài khoản của tôi" : "Đăng nhập / Đăng ký"}
            </Link>
            <div className="home-nav-ctas">
              <a className="home-nav-call" href="tel:0868506166"><HomeIcon name="phone" size={18} /> Gọi 0868 506 166</a>
              <Link className="home-nav-partner" to="/affiliate" onClick={() => setOpen(false)}>Đăng ký CTV</Link>
            </div>
          </div>
        </nav>
        <div className="home-header-actions">
          {searching ? (
            <SearchBox onClose={() => setSearching(false)} />
          ) : (
            <button aria-label="Tìm kiếm" data-tip="Tìm kiếm" onClick={() => setSearching(true)}>
              <HomeIcon name="search" size={18} />
            </button>
          )}
          <Link className="home-wish" to="/wishlist" aria-label={`Yêu thích, ${wishCount} sản phẩm`} data-tip="Yêu thích">
            <HomeIcon name="heart" size={18} />
            {wishCount > 0 && <span>{wishCount > 99 ? "99+" : wishCount}</span>}
          </Link>
          {customer ? <CustomerBell userId={customer.user.id} /> : <GuestBell />}
          <Link className="home-account" to={account ?? "/login"} state={account ? undefined : loginState} aria-label={account ? "Tài khoản của tôi" : "Đăng nhập"} data-tip={account ? "Tài khoản" : "Đăng nhập"}>
            <HomeIcon name="user" size={18} />
          </Link>
          <button className="home-cart" onClick={openCart} aria-label={`Giỏ hàng, ${count} sản phẩm`} data-tip="Giỏ hàng">
            <HomeIcon name="cart" size={18} />
            {count > 0 && <span key={count} className="t-badge-pop">{count > 99 ? "99+" : count}</span>}
          </button>
          <Link className="home-ctv-button" to="/affiliate">
            Đăng ký CTV
          </Link>
          <button className="home-menu-button" onClick={() => setOpen(true)} aria-label="Mở menu">
            <HomeIcon name="menu" />
          </button>
        </div>
        {open && (
          <button
            className="home-nav-overlay"
            onClick={() => setOpen(false)}
            aria-label="Đóng menu"
          />
        )}
      </header>
      <CustomerToasts />
    </>
  );
}
