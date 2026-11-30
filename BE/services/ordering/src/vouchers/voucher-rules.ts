/** Luật tính mã giảm giá, thuần hàm để dễ kiểm thử. Tiền là bigint VND. */
export interface VoucherRule {
  discountType: 'PERCENT' | 'FIXED';
  discountValue: bigint;
  maxDiscount: bigint | null;
  minSubtotal: bigint;
  usageLimit: number | null;
  usedCount: number;
  startsAt: Date | null;
  endsAt: Date | null;
  isActive: boolean;
}

export type VoucherCheck = { ok: true; discount: bigint } | { ok: false; message: string };

/** Số tiền giảm: PERCENT theo % (làm tròn xuống, có trần), FIXED cố định; không bao giờ vượt giá trị sản phẩm. */
export function computeDiscount(v: Pick<VoucherRule, 'discountType' | 'discountValue' | 'maxDiscount'>, subtotal: bigint): bigint {
  let d = v.discountType === 'PERCENT' ? (subtotal * v.discountValue) / 100n : v.discountValue;
  if (v.maxDiscount !== null && d > v.maxDiscount) d = v.maxDiscount;
  if (d > subtotal) d = subtotal;
  return d < 0n ? 0n : d;
}

const vnd = (n: bigint) => `${n.toLocaleString('vi-VN')}đ`;

/** Mã dùng được cho giá trị sản phẩm `subtotal` tại thời điểm `now` không; nếu được thì giảm bao nhiêu. */
export function evaluateVoucher(v: VoucherRule, subtotal: bigint, now: Date): VoucherCheck {
  if (!v.isActive) return { ok: false, message: 'Mã giảm giá hiện không áp dụng' };
  if (v.startsAt && now < v.startsAt) return { ok: false, message: 'Mã giảm giá chưa đến thời gian áp dụng' };
  if (v.endsAt && now >= v.endsAt) return { ok: false, message: 'Mã giảm giá đã hết hạn' };
  if (v.usageLimit !== null && v.usedCount >= v.usageLimit) return { ok: false, message: 'Mã giảm giá đã hết lượt sử dụng' };
  if (subtotal < v.minSubtotal) return { ok: false, message: `Đơn hàng cần từ ${vnd(v.minSubtotal)} để dùng mã này` };
  return { ok: true, discount: computeDiscount(v, subtotal) };
}
