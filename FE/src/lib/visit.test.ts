import { describe, expect, it } from 'vitest';
import { currentSource, detectSource, nextVisit, VISIT_IDLE_MS, visitorId } from './visit';
import { MemoryStore } from './storage';

const own = 'phucvi.hwingroup.com';

describe('nhận nguồn khách vào web', () => {
  it('theo utm_source, dấu vết ứng dụng hoặc trang trước', () => {
    expect(detectSource({ search: '?utm_source=Fanpage', ownHost: own })).toBe('fanpage');
    expect(detectSource({ search: '?fbclid=abc', ownHost: own })).toBe('facebook');
    expect(detectSource({ search: '', referrer: 'https://www.google.com.vn/', ownHost: own })).toBe('google');
    expect(detectSource({ search: '', referrer: 'https://www.bing.com/search', ownHost: own })).toBe('bing');
    expect(detectSource({ search: '', referrer: 'https://baomoi.com/x', ownHost: own })).toBe('referral');
  });

  it('đi tiếp trong web hoặc gõ thẳng: không có nguồn mới', () => {
    expect(detectSource({ search: '', referrer: `https://${own}/products`, ownHost: own })).toBeNull();
    expect(detectSource({ search: '', ownHost: own })).toBeNull();
  });
});

describe('lượt vào', () => {
  it('lượt mới khi chưa có, im quá 30 phút, hoặc đến từ nguồn khác', () => {
    expect(nextVisit(null, null, 1000)).toEqual({ state: { source: 'direct', lastAt: 1000 }, isNew: true });
    const prev = { source: 'google', lastAt: 1000 };
    expect(nextVisit(prev, null, 2000)).toEqual({ state: { source: 'google', lastAt: 2000 }, isNew: false });
    expect(nextVisit(prev, 'google', 2000).isNew).toBe(false);
    expect(nextVisit(prev, 'facebook', 2000)).toEqual({ state: { source: 'facebook', lastAt: 2000 }, isNew: true });
    expect(nextVisit(prev, null, 1000 + VISIT_IDLE_MS + 1)).toEqual({ state: { source: 'direct', lastAt: 1000 + VISIT_IDLE_MS + 1 }, isNew: true });
  });

  it('nguồn hiện tại hết hạn sau 30 phút; mã người xem giữ nguyên trên máy', () => {
    const store = new MemoryStore();
    store.setItem('pv.visit', JSON.stringify({ source: 'zalo', lastAt: 1000 }));
    expect(currentSource(store, 2000)).toBe('zalo');
    expect(currentSource(store, 1000 + VISIT_IDLE_MS + 1)).toBeNull();
    const id = visitorId(store);
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(visitorId(store)).toBe(id);
  });
});
