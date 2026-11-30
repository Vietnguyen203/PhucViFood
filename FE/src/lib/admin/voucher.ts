import { formatVnd } from '../money';

export interface AdminVoucher {
  id: string; code: string; description: string | null; discountType: 'PERCENT' | 'FIXED'; discountValue: number; maxDiscount: number | null;
  minSubtotal: number; usageLimit: number | null; usedCount: number; startsAt: string | null; endsAt: string | null; isActive: boolean; createdAt: string;
}

/** Mô tả ngắn mức giảm, vd "Giảm 10% (tối đa 30.000₫)" hoặc "Giảm 50.000₫". */
export function describeDiscount(v: Pick<AdminVoucher, 'discountType' | 'discountValue' | 'maxDiscount'>): string {
  if (v.discountType === 'FIXED') return `Giảm ${formatVnd(v.discountValue)}`;
  return `Giảm ${v.discountValue}%${v.maxDiscount ? ` (tối đa ${formatVnd(v.maxDiscount)})` : ''}`;
}

export type VoucherState = 'off' | 'scheduled' | 'expired' | 'used-up' | 'live';

/** Tình trạng hiện tại để admin nhìn là biết mã có đang dùng được không. Thứ tự ưu tiên: tắt, chưa đến giờ, hết hạn, hết lượt. */
export function voucherState(v: Pick<AdminVoucher, 'isActive' | 'startsAt' | 'endsAt' | 'usageLimit' | 'usedCount'>, now: Date = new Date()): VoucherState {
  if (!v.isActive) return 'off';
  if (v.startsAt && now < new Date(v.startsAt)) return 'scheduled';
  if (v.endsAt && now >= new Date(v.endsAt)) return 'expired';
  if (v.usageLimit !== null && v.usedCount >= v.usageLimit) return 'used-up';
  return 'live';
}

const pad = (n: number) => String(n).padStart(2, '0');

/** ISO -> giá trị cho ô datetime-local (giờ địa phương của trình duyệt); rỗng nếu không có. */
export function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Giá trị ô datetime-local -> ISO (UTC); rỗng hoặc sai thì null. */
export function fromLocalInput(v: string): string | null {
  if (!v.trim()) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
