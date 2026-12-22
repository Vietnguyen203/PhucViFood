import { describe, expect, it } from 'vitest';
import { ga4Ecommerce, hasAnyId, pixelEcommerce, readConsent, sanitizeIds, toTrackItem, writeConsent, CONSENT_KEY } from './analytics';
import { MemoryStore } from './storage';

describe('analytics', () => {
  it('chỉ nhận mã GA4 / Pixel đúng dạng', () => {
    expect(sanitizeIds({ ga4Id: 'G-AB12CD34', metaPixelId: '123456789012345' })).toEqual({ ga4Id: 'G-AB12CD34', metaPixelId: '123456789012345' });
    expect(sanitizeIds({ ga4Id: 'G-x"><script>', metaPixelId: '12a' })).toEqual({ ga4Id: null, metaPixelId: null });
    expect(sanitizeIds(null)).toEqual({ ga4Id: null, metaPixelId: null });
    expect(hasAnyId({ ga4Id: null, metaPixelId: '123456' })).toBe(true);
    expect(hasAnyId({ ga4Id: null, metaPixelId: null })).toBe(false);
  });

  it('chỉ nhớ "Đồng ý"; "Từ chối" và giá trị lạ coi như chưa chọn', () => {
    const store = new MemoryStore();
    expect(readConsent(store)).toBeNull();
    writeConsent(store, 'granted');
    expect(readConsent(store)).toBe('granted');
    writeConsent(store, 'denied');
    expect(readConsent(store)).toBeNull();
    store.setItem(CONSENT_KEY, 'denied'); // lựa chọn cũ đã lưu trước bản này
    expect(readConsent(store)).toBeNull();
    store.setItem(CONSENT_KEY, 'maybe');
    expect(readConsent(store)).toBeNull();
  });

  it('dựng tham số sự kiện GA4 và Pixel từ dòng giỏ', () => {
    const items = [
      toTrackItem({ productId: 'p1', variantId: 'v1', variantName: 'Tím', name: 'Miến (Tím)', slug: 'mien', imageUrl: null, unit: null, price: 50_000, quantity: 2 }),
      toTrackItem({ productId: 'p1', variantId: 'v2', variantName: 'Đỏ', name: 'Miến (Đỏ)', slug: 'mien', imageUrl: null, unit: null, price: 60_000, quantity: 1 }),
    ];
    expect(ga4Ecommerce(items, 160_000, { transaction_id: 'PV-1' })).toEqual({
      currency: 'VND', value: 160_000, transaction_id: 'PV-1',
      items: [
        { item_id: 'p1', item_name: 'Miến (Tím)', price: 50_000, quantity: 2, item_variant: 'Tím' },
        { item_id: 'p1', item_name: 'Miến (Đỏ)', price: 60_000, quantity: 1, item_variant: 'Đỏ' },
      ],
    });
    expect(pixelEcommerce(items, 160_000)).toEqual({
      currency: 'VND', value: 160_000, content_type: 'product', content_ids: ['p1'], num_items: 3,
      contents: [{ id: 'p1', quantity: 2, item_price: 50_000 }, { id: 'p1', quantity: 1, item_price: 60_000 }],
    });
  });
});
