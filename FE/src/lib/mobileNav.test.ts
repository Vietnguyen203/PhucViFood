import { describe, expect, it } from 'vitest';
import { activeMobileTab, hidesMobileTabBar } from './mobileNav';

describe('hidesMobileTabBar', () => {
  it('ẩn ở thanh toán, trang sản phẩm, khu CTV', () => {
    for (const p of ['/checkout', '/checkout/vnpay', '/products/mien-ga', '/affiliate', '/affiliate/register', '/affiliate/account/links']) {
      expect(hidesMobileTabBar(p)).toBe(true);
    }
  });
  it('hiện ở các trang còn lại', () => {
    for (const p of ['/', '/search', '/categories/fast-food', '/wishlist', '/orders', '/news', '/login', '/products']) {
      expect(hidesMobileTabBar(p)).toBe(false);
    }
  });
});

describe('activeMobileTab', () => {
  it('trang chủ và neo danh mục', () => {
    expect(activeMobileTab('/', '')).toBe('home');
    expect(activeMobileTab('/', '#categories')).toBe('categories');
    expect(activeMobileTab('/', '#best-sellers')).toBe('home');
  });
  it('các trang khác', () => {
    expect(activeMobileTab('/categories/fast-food', '')).toBe('categories');
    expect(activeMobileTab('/products', '')).toBe('categories');
    expect(activeMobileTab('/wishlist', '')).toBe('wishlist');
    expect(activeMobileTab('/login', '')).toBe('account');
    expect(activeMobileTab('/account', '')).toBe('account');
    expect(activeMobileTab('/search', '')).toBeNull();
  });
});
