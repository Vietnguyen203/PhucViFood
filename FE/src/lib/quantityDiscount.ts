// Giảm theo số lượng do admin đặt cho từng sản phẩm: mua từ minQuantity (gộp mọi phân loại) thì mỗi món giảm percent%.
// Số ở đây chỉ để HIỂN THỊ; backend tính lại đúng quy tắc này lúc đặt hàng (catalog products/quantity-discounts.ts).

export interface QuantityDiscount { minQuantity: number; percent: number }

export const MAX_QUANTITY_DISCOUNTS = 5;

/** % giảm cho tổng số lượng `quantity`: bậc cao nhất đã đạt, 0 nếu chưa đạt bậc nào. */
export function quantityDiscountPercent(tiers: readonly QuantityDiscount[] | null | undefined, quantity: number): number {
  let pct = 0;
  for (const t of tiers ?? []) if (quantity >= t.minQuantity) pct = Math.max(pct, t.percent);
  return pct;
}

/** Đơn giá sau giảm: tiền giảm làm tròn xuống (giống backend). */
export const discountedPrice = (price: number, percent: number): number => price - Math.floor((price * percent) / 100);

/** Sản phẩm có ưu đãi (đang giảm giá hoặc có mua nhiều giảm) để gắn nhãn hộp quà. */
export const hasOffer = (p: { discountPercent?: number | null; quantityDiscounts?: readonly QuantityDiscount[] | null }): boolean =>
  (p.discountPercent ?? 0) > 0 || !!p.quantityDiscounts?.length;

/** Bậc admin đang nhập (chuỗi trong ô). */
export interface QuantityDiscountDraft { minQuantity: string; percent: string }

/** Kiểm tra bậc trước khi gửi; trả câu lỗi hoặc null. Dòng để trống cả hai ô thì bỏ qua. */
export function quantityDiscountsProblem(drafts: readonly QuantityDiscountDraft[]): string | null {
  const tiers = parseDrafts(drafts);
  if (tiers === null) return 'Mỗi bậc cần số lượng từ 2 trở lên và % giảm từ 1 đến 90';
  const sorted = [...tiers].sort((a, b) => a.minQuantity - b.minQuantity);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].minQuantity === sorted[i - 1].minQuantity) return `Hai bậc cùng số lượng ${sorted[i].minQuantity}`;
    if (sorted[i].percent <= sorted[i - 1].percent) return 'Mua nhiều hơn phải được giảm nhiều hơn';
  }
  return null;
}

/** Bậc hợp lệ để gửi API (bỏ dòng trống); null nếu có dòng sai. */
export function parseDrafts(drafts: readonly QuantityDiscountDraft[]): QuantityDiscount[] | null {
  const out: QuantityDiscount[] = [];
  for (const d of drafts) {
    if (!d.minQuantity.trim() && !d.percent.trim()) continue;
    const minQuantity = Number(d.minQuantity.trim());
    const percent = Number(d.percent.trim().replace(',', '.'));
    if (!Number.isInteger(minQuantity) || minQuantity < 2 || minQuantity > 999 || !Number.isInteger(percent) || percent < 1 || percent > 90) return null;
    out.push({ minQuantity, percent });
  }
  return out;
}
