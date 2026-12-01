// Yêu cầu rút hoa hồng của cộng tác viên (API /me/payout-requests và /payout-requests). Tiền là số nguyên VND.

export type PayoutRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export interface PayoutRequest {
  id: string;
  affiliateId: string;
  /** Số dư rút được lúc gửi yêu cầu (tham khảo; đợt chi lấy số thật lúc duyệt). */
  amount: number;
  status: PayoutRequestStatus;
  note: string | null;
  bank: { name: string; accountNo: string; accountHolder: string };
  rejectReason: string | null;
  handledAt: string | null;
  payoutId: string | null;
  createdAt: string;
  /** Chỉ có ở danh sách của admin. */
  affiliate?: { fullName: string; referralCode: string; phone: string } | null;
}

export type BlockedReason = 'NOT_ACTIVE' | 'OPEN_REQUEST' | 'NO_PAYMENT_INFO' | 'BELOW_MINIMUM';

/** Số dư rút được và điều kiện rút của CTV đang đăng nhập. */
export interface PayoutBalance {
  confirmedAmount: number;
  pendingAdjustmentAmount: number;
  availableAmount: number;
  minPayoutAmount: number;
  canRequest: boolean;
  blockedReason: BlockedReason | null;
  blockedMessage: string | null;
  openRequest: PayoutRequest | null;
}

export const PAYOUT_REQUEST_STATUS_LABEL: Record<PayoutRequestStatus, string> = {
  PENDING: 'Chờ xử lý', APPROVED: 'Đã chi trả', REJECTED: 'Bị từ chối', CANCELLED: 'Đã hủy',
};

export const payoutRequestTone = (s: PayoutRequestStatus): 'gray' | 'green' | 'red' | 'amber' | 'blue' =>
  s === 'APPROVED' ? 'green' : s === 'REJECTED' ? 'red' : s === 'PENDING' ? 'amber' : 'gray';

/** Còn thiếu bao nhiêu để đạt mức tối thiểu (0 nếu đã đạt); dùng cho dòng nhắc "cần thêm ...". */
export const shortfall = (available: number, min: number): number => Math.max(0, min - available);

/** Tiến độ tới mức tối thiểu theo phần trăm, giới hạn 0-100 (mức tối thiểu 0 thì coi như đạt). */
export function progressPercent(available: number, min: number): number {
  if (min <= 0) return 100;
  return Math.max(0, Math.min(100, Math.floor((available / min) * 100)));
}

/** Thông tin chuyển khoản gọn một dòng: "Vietcombank · 0011223344 · NGUYEN VAN A". */
export const bankLine = (b: { name: string; accountNo: string; accountHolder: string }): string => `${b.name} · ${b.accountNo} · ${b.accountHolder}`;
