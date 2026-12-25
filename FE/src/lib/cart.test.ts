import { describe, expect, it } from 'vitest';
import {
  addToCart, cartCount, cartSubtotal, EMPTY_CART, estimateShipping, lineKey, linePrice, MAX_QUANTITY, mergeCarts, parseCart, removeFromCart, setQuantity, subtractLines,
} from './cart';

const khoGa = { id: 'p1', name: 'Khô gà lá chanh', slug: 'kho-ga', imageUrl: null, unit: 'hộp 500g', price: 145_000 };
const lapXuong = { id: 'p2', name: 'Lạp xưởng tươi', slug: 'lap-xuong', imageUrl: 'https://x/y.png', unit: null, price: 189_000 };

describe('giỏ hàng', () => {
  it('thêm sản phẩm mới và cộng dồn số lượng sản phẩm đã có', () => {
    let c = addToCart(EMPTY_CART, khoGa);
    c = addToCart(c, lapXuong, 2);
    c = addToCart(c, khoGa, 3);
    expect(c.lines).toHaveLength(2);
    expect(c.lines.find((l) => l.productId === 'p1')?.quantity).toBe(4);
    expect(cartCount(c)).toBe(6);
    expect(cartSubtotal(c)).toBe(4 * 145_000 + 2 * 189_000);
  });

  it('không đổi state gốc (bất biến)', () => {
    const before = addToCart(EMPTY_CART, khoGa);
    const snapshot = JSON.stringify(before);
    addToCart(before, khoGa, 5);
    setQuantity(before, 'p1|', 9);
    removeFromCart(before, 'p1|');
    expect(JSON.stringify(before)).toBe(snapshot);
  });

  it('số lượng bị chặn ở MAX_QUANTITY và bỏ qua giá trị không hợp lệ', () => {
    expect(addToCart(EMPTY_CART, khoGa, MAX_QUANTITY + 500).lines[0].quantity).toBe(MAX_QUANTITY);
    expect(addToCart(addToCart(EMPTY_CART, khoGa, MAX_QUANTITY), khoGa, 10).lines[0].quantity).toBe(MAX_QUANTITY);
    expect(addToCart(EMPTY_CART, khoGa, 0)).toBe(EMPTY_CART);
    expect(addToCart(EMPTY_CART, khoGa, -3)).toBe(EMPTY_CART);
    expect(addToCart(EMPTY_CART, khoGa, 2.9).lines[0].quantity).toBe(2);
  });

  it('thêm lại thì cập nhật giá theo giá mới nhất', () => {
    const c = addToCart(addToCart(EMPTY_CART, khoGa), { ...khoGa, price: 139_000 });
    expect(c.lines[0].price).toBe(139_000);
  });

  it('đặt số lượng; về 0 hoặc âm thì bỏ dòng', () => {
    let c = addToCart(addToCart(EMPTY_CART, khoGa), lapXuong);
    c = setQuantity(c, 'p1|', 5);
    expect(c.lines.find((l) => l.productId === 'p1')?.quantity).toBe(5);
    expect(setQuantity(c, 'p1|', 0).lines.map((l) => l.productId)).toEqual(['p2']);
    expect(setQuantity(c, 'p2|', -1).lines.map((l) => l.productId)).toEqual(['p1']);
    expect(removeFromCart(c, 'p2|').lines.map((l) => l.productId)).toEqual(['p1']);
  });
});

describe('phí ship tạm tính', () => {
  it('đồng giá 30.000đ; miễn phí từ 1.000.000đ; giỏ trống thì 0', () => {
    expect(estimateShipping(0)).toBe(0);
    expect(estimateShipping(100_000)).toBe(30_000);
    expect(estimateShipping(999_999)).toBe(30_000);
    expect(estimateShipping(1_000_000)).toBe(0);
  });
});

describe('parseCart (đọc từ bộ nhớ cục bộ)', () => {
  it('đọc lại đúng giỏ đã lưu', () => {
    const c = addToCart(addToCart(EMPTY_CART, khoGa, 2), lapXuong);
    expect(parseCart(JSON.stringify(c))).toEqual(c);
  });

  it('dữ liệu hỏng, rỗng hoặc sai dạng thì về giỏ trống, không ném lỗi', () => {
    for (const raw of [null, '', '{', 'null', '[]', '{"lines":"x"}', '{"lines":null}']) expect(parseCart(raw)).toEqual(EMPTY_CART);
  });

  it('bỏ từng dòng sai (thiếu id, giá không phải số, số lượng <= 0), giữ dòng đúng và chặn số lượng quá lớn', () => {
    const raw = JSON.stringify({ lines: [
      { productId: 'p1', name: 'A', price: 1000, quantity: 2 },
      { name: 'thiếu id', price: 1, quantity: 1 },
      { productId: 'p3', name: 'giá chữ', price: 'abc', quantity: 1 },
      { productId: 'p4', name: 'số lượng 0', price: 1, quantity: 0 },
      { productId: 'p5', name: 'quá lớn', price: 1, quantity: 99_999 },
      null,
    ] });
    const c = parseCart(raw);
    expect(c.lines.map((l) => l.productId)).toEqual(['p1', 'p5']);
    expect(c.lines[1].quantity).toBe(MAX_QUANTITY);
  });
});

describe('giỏ hàng có phân loại', () => {
  const p = { id: 'p1', name: 'Vợt', slug: 'vot', imageUrl: '/vot.jpg', unit: null, price: 1_400_000 };
  it('cùng sản phẩm khác phân loại là hai dòng, giá và ảnh theo phân loại', () => {
    let c = addToCart(EMPTY_CART, p, 1, { id: 'v1', name: 'Tím / 16mm', price: 1_689_655, imageUrl: '/tim.jpg' });
    c = addToCart(c, p, 2, { id: 'v2', name: 'Đỏ / 14mm', price: 1_400_000, imageUrl: null });
    c = addToCart(c, p, 1, { id: 'v1', name: 'Tím / 16mm', price: 1_689_655, imageUrl: '/tim.jpg' });
    expect(c.lines.map((l) => [lineKey(l), l.quantity, l.price, l.imageUrl, l.variantName])).toEqual([
      ['p1|v1', 2, 1_689_655, '/tim.jpg', 'Tím / 16mm'],
      ['p1|v2', 2, 1_400_000, '/vot.jpg', 'Đỏ / 14mm'],
    ]);
    expect(removeFromCart(c, 'p1|v1').lines.map(lineKey)).toEqual(['p1|v2']);
    expect(parseCart(JSON.stringify(c))).toEqual(c);
  });
  it('giỏ bản cũ (chưa có phân loại) vẫn đọc được', () => {
    const old = JSON.stringify({ lines: [{ productId: 'p1', name: 'Khô cá', slug: 'kho-ca', imageUrl: null, unit: null, price: 100, quantity: 2 }] });
    expect(parseCart(old).lines[0]).toMatchObject({ productId: 'p1', variantId: null, variantName: null, quantity: 2 });
  });
});

describe('gộp giỏ khi đăng nhập và trừ dòng đã đặt', () => {
  const tim = { id: 'v1', name: 'Tím', price: 150_000, imageUrl: null };
  it('gộp giỏ khách vào giỏ tài khoản: cùng dòng cộng số lượng, lấy giá mới; dòng mới thêm vào cuối', () => {
    const saved = addToCart(addToCart(EMPTY_CART, khoGa, 2), lapXuong);
    const guest = addToCart(addToCart(EMPTY_CART, { ...khoGa, price: 150_000 }, 3), khoGa, 1, tim);
    const merged = mergeCarts(saved, guest);
    expect(merged.lines.map((l) => [lineKey(l), l.quantity, l.price])).toEqual([
      ['p1|', 5, 150_000], ['p2|', 1, 189_000], ['p1|v1', 1, 150_000],
    ]);
  });
  it('gộp không vượt quá MAX_QUANTITY, giỏ khách trống thì giữ nguyên', () => {
    const saved = addToCart(EMPTY_CART, khoGa, MAX_QUANTITY - 1);
    expect(mergeCarts(saved, addToCart(EMPTY_CART, khoGa, 5)).lines[0].quantity).toBe(MAX_QUANTITY);
    expect(mergeCarts(saved, EMPTY_CART)).toEqual(saved);
  });
  it('trừ đúng số lượng đã đặt, hết thì bỏ dòng, dòng chưa đặt giữ nguyên', () => {
    // Giỏ sau khi gộp: khô gà 5 (đặt 3), lạp xưởng 1 (đặt 1), tổ hợp tím 2 (không đặt).
    const cart = addToCart(addToCart(addToCart(EMPTY_CART, khoGa, 5), lapXuong), khoGa, 2, tim);
    const left = subtractLines(cart, [{ productId: 'p1', variantId: null, quantity: 3 }, { productId: 'p2', variantId: null, quantity: 1 }]);
    expect(left.lines.map((l) => [lineKey(l), l.quantity])).toEqual([['p1|', 2], ['p1|v1', 2]]);
    expect(subtractLines(cart, cart.lines)).toEqual(EMPTY_CART);
  });
});

describe('giảm theo số lượng trong giỏ', () => {
  const tiers = [{ minQuantity: 3, percent: 10 }];
  const beef = { id: 'b', name: 'Bò', slug: 'bo', imageUrl: null, unit: null, price: 339_000, quantityDiscounts: tiers };
  it('gộp các phân loại cùng sản phẩm để xét bậc', () => {
    let s = addToCart(EMPTY_CART, beef, 2, { id: 'v1', name: 'Cay nồng', price: 339_000, imageUrl: null });
    expect(cartSubtotal(s)).toBe(678_000);
    s = addToCart(s, beef, 1, { id: 'v2', name: 'Cay vừa', price: 339_000, imageUrl: null });
    expect(s.lines.map((l) => linePrice(s, l))).toEqual([305_100, 305_100]);
    expect(cartSubtotal(s)).toBe(915_300);
    expect(parseCart(JSON.stringify(s)).lines[0].quantityDiscounts).toEqual(tiers); // còn sau khi tải lại trang
  });
});
