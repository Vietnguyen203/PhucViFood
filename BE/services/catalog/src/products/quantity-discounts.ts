import { AppException } from '@phucvi/shared-library/api';

/** Một bậc giảm theo số lượng: mua từ minQuantity (gộp mọi phân loại của sản phẩm) thì giảm percent% giá mỗi món. */
export interface QuantityDiscount { minQuantity: number; percent: number }

export const MAX_QUANTITY_DISCOUNTS = 5;

/** Đọc cột JSON quantity_discounts, bỏ phần tử sai dạng; luôn sắp theo minQuantity tăng dần. */
export function readQuantityDiscounts(v: unknown): QuantityDiscount[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((t): t is QuantityDiscount => Number.isInteger(t?.minQuantity) && Number.isInteger(t?.percent) && t.minQuantity >= 2 && t.percent >= 1 && t.percent <= 90)
    .map((t) => ({ minQuantity: t.minQuantity, percent: t.percent }))
    .sort((a, b) => a.minQuantity - b.minQuantity);
}

/** Chuẩn hóa bậc admin gửi: sắp tăng dần; số lượng không trùng; mua nhiều hơn phải giảm nhiều hơn (tránh nhập nhầm). */
export function normalizeQuantityDiscounts(tiers: QuantityDiscount[]): QuantityDiscount[] {
  const sorted = [...tiers].sort((a, b) => a.minQuantity - b.minQuantity);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].minQuantity === sorted[i - 1].minQuantity) {
      throw AppException.validation([{ field: 'quantityDiscounts', messages: [`hai bậc cùng số lượng ${sorted[i].minQuantity}`] }]);
    }
    if (sorted[i].percent <= sorted[i - 1].percent) {
      throw AppException.validation([{ field: 'quantityDiscounts', messages: ['mua nhiều hơn phải được giảm nhiều hơn'] }]);
    }
  }
  return sorted.map((t) => ({ minQuantity: t.minQuantity, percent: t.percent }));
}

/** % giảm áp cho tổng số lượng `quantity`: bậc cao nhất đã đạt, 0 nếu chưa đạt bậc nào. */
export function quantityDiscountPercent(tiers: QuantityDiscount[], quantity: number): number {
  let pct = 0;
  for (const t of tiers) if (quantity >= t.minQuantity) pct = Math.max(pct, t.percent);
  return pct;
}

/** Đơn giá sau giảm (VND nguyên): tiền giảm làm tròn xuống nên khách không bao giờ trả thấp hơn mức giảm đã đặt. */
export const discountedUnitPrice = (price: bigint, percent: number): bigint => price - (price * BigInt(percent)) / 100n;
