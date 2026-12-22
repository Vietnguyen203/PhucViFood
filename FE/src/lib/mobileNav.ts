/** Thanh điều hướng dưới cùng màn hình trên điện thoại (cửa hàng). */

export type MobileTab = 'home' | 'categories' | 'wishlist' | 'cart' | 'account';

/**
 * Trang không hiện thanh dưới:
 * - Thanh toán: để nút đặt hàng là hành động duy nhất ở đáy màn hình.
 * - Trang sản phẩm: dùng thanh mua (giá, Thêm vào giỏ, Mua ngay) thay thế.
 * - Trang CTV (/affiliate...): có đầu trang và nút đăng ký riêng.
 */
export function hidesMobileTabBar(pathname: string): boolean {
  return /^\/(checkout|products\/[^/]+|affiliate)(\/|$)/.test(pathname);
}

/** Mục đang chọn theo đường dẫn (ô "categories" là trang Sản phẩm và danh mục); giỏ hàng là hộp thoại nên không bao giờ "đang chọn" theo trang. */
export function activeMobileTab(pathname: string, hash: string): MobileTab | null {
  if (pathname === '/') return hash === '#categories' ? 'categories' : 'home';
  if (pathname === '/products' || pathname.startsWith('/categories/')) return 'categories';
  if (pathname === '/wishlist') return 'wishlist';
  if (/^\/(account|login|register|forgot-password|reset-password)(\/|$)/.test(pathname)) return 'account';
  return null;
}
