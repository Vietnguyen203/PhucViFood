import { timingSafeEqual } from 'node:crypto';

/**
 * Webhook của SePay (https://docs.sepay.vn): SePay theo dõi tài khoản ngân hàng, có giao dịch thì POST JSON về cửa hàng.
 * Phần này chỉ đọc dữ liệu và quyết định; ghi database ở SepayService.
 */
export interface SepayPayload {
  /** Mã giao dịch của SePay (duy nhất): dùng chống ghi nhận trùng khi SePay gửi lại. */
  id: number;
  gateway: string;
  /** "YYYY-MM-DD HH:mm:ss" theo giờ Việt Nam. */
  transactionDate: string;
  accountNumber: string;
  content: string;
  transferType: 'in' | 'out';
  transferAmount: number;
  referenceCode: string | null;
}

/** Đọc và kiểm tra body SePay gửi; sai cấu trúc thì trả null (không ghi gì). */
export function parseSepayPayload(body: unknown): SepayPayload | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  const id = Number(b.id);
  const amount = Number(b.transferAmount);
  const type = b.transferType;
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  if (!Number.isSafeInteger(amount) || amount < 0) return null;
  if (type !== 'in' && type !== 'out') return null;
  const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
  return {
    id,
    gateway: str(b.gateway, 100),
    transactionDate: str(b.transactionDate, 40),
    accountNumber: str(b.accountNumber, 40),
    // SePay có thể tách được mã thanh toán vào "code"; gộp với nội dung để tìm mã đơn ở cả hai.
    content: [str(b.code, 100), str(b.content, 500), str(b.description, 500)].filter(Boolean).join(' '),
    transferType: type,
    transferAmount: amount,
    referenceCode: typeof b.referenceCode === 'string' ? b.referenceCode.slice(0, 100) : null,
  };
}

/** Giờ Việt Nam ("YYYY-MM-DD HH:mm:ss") -> Date; sai định dạng thì lấy thời điểm nhận. */
export function parseVnTime(s: string, fallback = new Date()): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/.exec(s.trim());
  if (!m) return fallback;
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}+07:00`);
  return Number.isNaN(d.getTime()) ? fallback : d;
}

const CODE_CHARS = 'A-HJKMNP-Z2-9'; // bảng chữ của mã đơn (không có I, L, O, 0, 1)

/**
 * Tìm mã đơn trong nội dung chuyển khoản. Ngân hàng hay bỏ dấu gạch, thêm chữ (vd "MBVCB.123 PV261202G7FR CHUYEN TIEN"),
 * nên bỏ hết ký tự không phải chữ/số rồi tìm "PV" + 6 số + 4 ký tự. Trả mã chuẩn "PV-yymmdd-XXXX" hoặc null.
 */
export function extractOrderCode(content: string): string | null {
  const flat = content.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const m = new RegExp(`PV(\\d{6})([${CODE_CHARS}]{4})`).exec(flat);
  return m ? `PV-${m[1]}-${m[2]}` : null;
}

/** Kiểm tra header "Authorization: Apikey <khóa>" (so sánh hằng thời gian). */
export function isValidApiKey(header: string | undefined, key: string): boolean {
  const m = /^Apikey\s+(.+)$/i.exec((header ?? '').trim());
  if (!m || !key) return false;
  const a = Buffer.from(m[1].trim());
  const b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}

export type MatchResult = 'MATCHED' | 'NO_ORDER' | 'AMOUNT_MISMATCH' | 'NOT_PAYABLE' | 'IGNORED';

export interface OrderForMatch {
  paymentMethod: string;
  paymentStatus: string;
  status: string;
  totalAmount: bigint;
}

/**
 * Quyết định với một giao dịch tiền vào đã tìm được đơn:
 * - MATCHED: đơn chuyển khoản đang chờ thanh toán, chưa hủy, nhận đủ (hoặc dư) tiền -> ghi nhận đã thanh toán.
 * - AMOUNT_MISMATCH: chuyển thiếu -> để admin xử lý.
 * - NOT_PAYABLE: đơn không chờ thanh toán chuyển khoản (đã trả, đã hủy, COD/VNPay) -> để admin xem (có thể phải hoàn tiền).
 */
export function decide(order: OrderForMatch, amount: number): { result: MatchResult; note: string } {
  const total = Number(order.totalAmount);
  if (order.paymentMethod !== 'BANK_QR') return { result: 'NOT_PAYABLE', note: `Đơn thanh toán bằng ${order.paymentMethod}, không phải chuyển khoản` };
  if (order.paymentStatus !== 'UNPAID') return { result: 'NOT_PAYABLE', note: `Đơn đang ở trạng thái thanh toán ${order.paymentStatus} (có thể khách chuyển hai lần)` };
  if (order.status === 'CANCELLED' || order.status === 'RETURNED') return { result: 'NOT_PAYABLE', note: `Đơn đã ${order.status === 'CANCELLED' ? 'hủy' : 'hoàn trả'} trước khi nhận tiền: cần hoàn tiền hoặc khôi phục đơn` };
  if (amount < total) return { result: 'AMOUNT_MISMATCH', note: `Chuyển thiếu: nhận ${amount}, đơn ${total}` };
  return { result: 'MATCHED', note: amount > total ? `Chuyển dư ${amount - total}` : '' };
}
