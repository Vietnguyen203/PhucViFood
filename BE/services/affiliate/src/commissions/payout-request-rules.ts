import type { AffiliateStatus } from '@phucvi/shared-library/contracts';

/** Luật cho yêu cầu rút hoa hồng, thuần hàm để dễ kiểm thử. Tiền là bigint VND. */
export type BlockReason = 'NOT_ACTIVE' | 'OPEN_REQUEST' | 'NO_PAYMENT_INFO' | 'BELOW_MINIMUM';

export type RequestCheck = { ok: true } | { ok: false; reason: BlockReason; message: string };

/** Số dư rút được: hoa hồng đã xác nhận chưa chi, trừ các khoản trừ chờ (sẽ bị trừ ở đợt chi kế tiếp); không âm. */
export function availableBalance(confirmed: bigint, pendingAdjustments: bigint): bigint {
  const v = confirmed - pendingAdjustments;
  return v > 0n ? v : 0n;
}

const vnd = (n: bigint) => `${n.toLocaleString('vi-VN')}đ`;

export interface RequestInput {
  status: AffiliateStatus;
  hasOpenRequest: boolean;
  hasPaymentInfo: boolean;
  available: bigint;
  min: bigint;
}

/** CTV có được gửi yêu cầu rút lúc này không; nếu không thì vì sao (thứ tự ưu tiên như dưới). */
export function checkRequest(i: RequestInput): RequestCheck {
  if (i.status !== 'ACTIVE') return { ok: false, reason: 'NOT_ACTIVE', message: 'Tài khoản cộng tác viên chưa được duyệt hoặc đang bị khóa, chưa thể rút tiền' };
  if (i.hasOpenRequest) return { ok: false, reason: 'OPEN_REQUEST', message: 'Bạn đang có một yêu cầu rút tiền chờ xử lý' };
  if (!i.hasPaymentInfo) return { ok: false, reason: 'NO_PAYMENT_INFO', message: 'Vui lòng cập nhật thông tin nhận tiền (ngân hàng, số tài khoản, chủ tài khoản) trong hồ sơ trước khi rút' };
  if (i.available <= 0n || i.available < i.min) {
    return { ok: false, reason: 'BELOW_MINIMUM', message: `Số dư rút được ${vnd(i.available)} chưa đạt mức tối thiểu ${vnd(i.min)}` };
  }
  return { ok: true };
}

export const hasPaymentInfo = (a: { bankName: string | null; bankAccountNo: string | null; bankAccountHolder: string | null }): boolean =>
  [a.bankName, a.bankAccountNo, a.bankAccountHolder].every((v) => typeof v === 'string' && v.trim().length > 0);
