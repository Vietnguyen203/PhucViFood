import { discountedPrice, quantityDiscountPercent, type QuantityDiscount } from './quantityDiscount';
import type { Product } from './types';

/** Một dòng trong giỏ. Giá chỉ để HIỂN THỊ: khi đặt hàng backend lấy giá và tên từ catalog, không tin dữ liệu từ giỏ. */
export interface CartLine {
  productId: string;
  /** Tổ hợp lựa chọn (màu, cỡ...) và tên của nó, vd "Tím / 16mm"; null với sản phẩm không có lựa chọn. */
  variantId: string | null;
  variantName: string | null;
  name: string;
  slug: string;
  imageUrl: string | null;
  unit: string | null;
  price: number;
  quantity: number;
  /** Bậc giảm theo số lượng của sản phẩm lúc thêm vào giỏ (chỉ để hiển thị). */
  quantityDiscounts?: QuantityDiscount[];
}

export interface CartState { lines: CartLine[] }

export const EMPTY_CART: CartState = { lines: [] };
/** Số lượng tối đa mỗi sản phẩm một đơn (giới hạn của API đặt hàng). */
export const MAX_QUANTITY = 1000;

export type Addable = Pick<Product, 'id' | 'name' | 'slug' | 'imageUrl' | 'unit' | 'price' | 'quantityDiscounts'>;
/** Tổ hợp khách đã chọn: giá và ảnh của tổ hợp thay cho giá, ảnh của sản phẩm. */
export interface ChosenVariant { id: string; name: string; price: number; imageUrl: string | null }

const clamp = (n: number) => Math.min(MAX_QUANTITY, Math.max(0, Math.floor(n)));

/** Khóa của một dòng giỏ: cùng sản phẩm nhưng khác tổ hợp là hai dòng. */
export const lineKey = (l: Pick<CartLine, 'productId' | 'variantId'>): string => `${l.productId}|${l.variantId ?? ''}`;

/** Thêm sản phẩm (kèm tổ hợp nếu có); đã có đúng dòng đó thì cộng dồn số lượng (tối đa MAX_QUANTITY). */
export function addToCart(state: CartState, product: Addable, quantity = 1, variant: ChosenVariant | null = null): CartState {
  const add = clamp(quantity);
  if (add <= 0) return state;
  const key = lineKey({ productId: product.id, variantId: variant?.id ?? null });
  const price = variant ? variant.price : product.price;
  const tiers = product.quantityDiscounts?.length ? { quantityDiscounts: product.quantityDiscounts } : {};
  if (state.lines.some((l) => lineKey(l) === key)) {
    return { lines: state.lines.map((l) => (lineKey(l) === key ? { ...l, quantity: clamp(l.quantity + add), price, ...tiers } : l)) };
  }
  return {
    lines: [...state.lines, {
      productId: product.id, variantId: variant?.id ?? null, variantName: variant?.name ?? null,
      name: product.name, slug: product.slug, imageUrl: variant?.imageUrl ?? product.imageUrl, unit: product.unit, price, quantity: add, ...tiers,
    }],
  };
}

/** Đặt số lượng cho dòng có khóa `key` (lineKey); từ 0 trở xuống thì bỏ dòng. */
export function setQuantity(state: CartState, key: string, quantity: number): CartState {
  const q = clamp(quantity);
  if (q <= 0) return removeFromCart(state, key);
  return { lines: state.lines.map((l) => (lineKey(l) === key ? { ...l, quantity: q } : l)) };
}

export function removeFromCart(state: CartState, key: string): CartState {
  return { lines: state.lines.filter((l) => lineKey(l) !== key) };
}

/**
 * Gộp giỏ `extra` (giỏ lúc chưa đăng nhập) vào giỏ `base` (giỏ đã lưu của tài khoản): cùng sản phẩm và tổ hợp thì cộng số lượng
 * (tối đa MAX_QUANTITY) và lấy giá mới nhất của `extra`; dòng mới thêm vào cuối.
 */
export function mergeCarts(base: CartState, extra: CartState): CartState {
  let lines = [...base.lines];
  for (const l of extra.lines) {
    const key = lineKey(l);
    const i = lines.findIndex((x) => lineKey(x) === key);
    if (i === -1) lines = [...lines, l];
    else lines = lines.map((x, j) => (j === i ? { ...x, ...l, quantity: clamp(x.quantity + l.quantity) } : x));
  }
  return { lines };
}

/**
 * Trừ các dòng vừa đặt hàng khỏi giỏ: giảm đúng số lượng đã đặt, hết thì bỏ dòng; dòng khác giữ nguyên
 * (vd giỏ đã lưu của tài khoản được gộp vào sau khi khách đăng nhập lúc đặt hàng).
 */
export function subtractLines(state: CartState, ordered: readonly Pick<CartLine, 'productId' | 'variantId' | 'quantity'>[]): CartState {
  const left = new Map<string, number>();
  for (const o of ordered) left.set(lineKey(o), (left.get(lineKey(o)) ?? 0) + o.quantity);
  const lines: CartLine[] = [];
  for (const l of state.lines) {
    const q = l.quantity - (left.get(lineKey(l)) ?? 0);
    if (q > 0) lines.push(q === l.quantity ? l : { ...l, quantity: q });
  }
  return { lines };
}

export const cartCount = (state: CartState): number => state.lines.reduce((n, l) => n + l.quantity, 0);
/** Đơn giá đã trừ giảm theo số lượng: xét tổng số món cùng sản phẩm trong giỏ (gộp mọi phân loại), giống backend. */
export function linePrice(state: CartState, line: CartLine): number {
  const same = state.lines.filter((l) => l.productId === line.productId);
  const tiers = same.find((l) => l.quantityDiscounts?.length)?.quantityDiscounts;
  return discountedPrice(line.price, quantityDiscountPercent(tiers, same.reduce((n, l) => n + l.quantity, 0)));
}

export const cartSubtotal = (state: CartState): number => state.lines.reduce((s, l) => s + linePrice(state, l) * l.quantity, 0);

/**
 * Phí ship TẠM TÍNH để khách hình dung trước khi đặt (đồng giá, miễn phí từ ngưỡng). Số chính thức do backend tính lúc đặt hàng
 * theo cấu hình của cửa hàng và trả về trong đơn; nếu cấu hình đổi thì số này có thể lệch.
 */
export const SHIPPING_ESTIMATE = { flatFee: 30_000, freeThreshold: 1_000_000 } as const;

export function estimateShipping(subtotal: number): number {
  if (subtotal <= 0) return 0;
  return subtotal >= SHIPPING_ESTIMATE.freeThreshold ? 0 : SHIPPING_ESTIMATE.flatFee;
}

/** Đọc giỏ từ bộ nhớ cục bộ, bỏ mọi dòng sai dạng (dữ liệu có thể bị sửa tay hoặc từ phiên bản cũ). */
export function parseCart(raw: string | null): CartState {
  if (!raw) return EMPTY_CART;
  try {
    const parsed = JSON.parse(raw) as { lines?: unknown };
    if (!parsed || !Array.isArray(parsed.lines)) return EMPTY_CART;
    const lines: CartLine[] = [];
    for (const l of parsed.lines as Array<Record<string, unknown>>) {
      if (typeof l?.productId !== 'string' || typeof l.name !== 'string' || typeof l.price !== 'number' || !Number.isFinite(l.price)) continue;
      const quantity = clamp(Number(l.quantity));
      if (quantity <= 0) continue;
      lines.push({
        productId: l.productId, variantId: typeof l.variantId === 'string' ? l.variantId : null, variantName: typeof l.variantName === 'string' ? l.variantName : null,
        name: l.name, slug: typeof l.slug === 'string' ? l.slug : '', imageUrl: typeof l.imageUrl === 'string' ? l.imageUrl : null,
        unit: typeof l.unit === 'string' ? l.unit : null, price: Math.max(0, Math.round(l.price)), quantity,
        ...(Array.isArray(l.quantityDiscounts) ? { quantityDiscounts: (l.quantityDiscounts as QuantityDiscount[]).filter((t) => Number.isInteger(t?.minQuantity) && Number.isInteger(t?.percent)) } : {}),
      });
    }
    return { lines };
  } catch {
    return EMPTY_CART;
  }
}
