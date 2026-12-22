import type { CartState } from './cart';
import type { StoredReferral } from './referral';
import { toOrderCookie } from './referral';
import type { OrderCookie, PaymentMethod } from './types';

export interface CheckoutForm {
  fullName: string;
  phone: string;
  email: string;
  province: string;
  ward: string;
  addressLine: string;
  note: string;
  paymentMethod: PaymentMethod;
  /** Mã CTV khách tự nhập (ưu tiên hơn link đã bấm). */
  referralCode: string;
  marketingConsent: boolean;
}

export const EMPTY_CHECKOUT: CheckoutForm = {
  fullName: '', phone: '', email: '', province: '', ward: '', addressLine: '', note: '', paymentMethod: 'COD', referralCode: '', marketingConsent: false,
};

export type CheckoutErrors = Partial<Record<keyof CheckoutForm | 'items', string>>;

/** Thông tin đang điền ở trang thanh toán, giữ trong phiên của tab (không mất khi khách rời trang để đăng nhập, quên mật khẩu...). */
export const CHECKOUT_DRAFT_KEY = 'pv.checkout.draft';

/** Bản nháp kèm chủ của nó (id tài khoản lúc lưu, null nếu chưa đăng nhập). */
export function serializeCheckoutDraft(form: CheckoutForm, owner: string | null): string {
  return JSON.stringify({ owner, form });
}

/**
 * Đọc bản nháp đã lưu cho người đang dùng `userId`. Nháp của tài khoản khác thì bỏ (máy dùng chung không lộ địa chỉ người trước);
 * nháp lúc chưa đăng nhập thì ai cũng dùng được (khách vừa điền rồi đăng nhập). Trường sai kiểu thì bỏ, thiếu thì lấy mặc định.
 */
export function parseCheckoutDraft(raw: string | null, userId: string | null): CheckoutForm | null {
  if (!raw) return null;
  try {
    const wrapper = JSON.parse(raw) as { owner?: unknown; form?: unknown } | null;
    if (!wrapper || typeof wrapper !== 'object') return null;
    const owner = typeof wrapper.owner === 'string' ? wrapper.owner : null;
    if (owner !== null && owner !== userId) return null;
    const v = wrapper.form as Record<string, unknown> | null;
    if (!v || typeof v !== 'object') return null;
    const out: CheckoutForm = { ...EMPTY_CHECKOUT };
    for (const k of ['fullName', 'phone', 'email', 'province', 'ward', 'addressLine', 'note', 'referralCode'] as const) {
      if (typeof v[k] === 'string') out[k] = (v[k] as string).slice(0, 500);
    }
    if (v.paymentMethod === 'COD' || v.paymentMethod === 'BANK_QR' || v.paymentMethod === 'VNPAY') out.paymentMethod = v.paymentMethod;
    if (typeof v.marketingConsent === 'boolean') out.marketingConsent = v.marketingConsent;
    return out;
  } catch {
    return null;
  }
}

/** SĐT lưu dạng +84xxxxxxxxx thành dạng quen thuộc 0xxxxxxxxx để khách dễ đọc, sửa. */
export function toLocalPhone(phone: string): string {
  const p = normalizeVnPhone(phone);
  return p ? `0${p.slice(3)}` : phone;
}

export type LastShipping = { name: string; phone: string; province: string; ward: string; addressLine: string };

/**
 * Điền sẵn người nhận, SĐT và địa chỉ theo đơn gần nhất của khách (cùng một bộ, vd người nhận khác chủ tài khoản).
 * Không đè lên ô khách đã tự sửa (`edited`) mà còn chữ; ô trống thì luôn điền.
 */
export function prefillFromLastOrder(form: CheckoutForm, shipping: LastShipping, edited: ReadonlySet<keyof CheckoutForm> = new Set()): CheckoutForm {
  const fill = (key: 'fullName' | 'phone' | 'province' | 'ward' | 'addressLine', next: string) =>
    (edited.has(key) && form[key].trim()) || !next.trim() ? form[key] : next;
  return {
    ...form,
    fullName: fill('fullName', shipping.name),
    phone: fill('phone', toLocalPhone(shipping.phone)),
    province: fill('province', shipping.province),
    ward: fill('ward', shipping.ward),
    addressLine: fill('addressLine', shipping.addressLine),
  };
}

/**
 * Chuẩn hóa SĐT Việt Nam về +84xxxxxxxxx, giống backend (chấp nhận "0912 345 678", "+84 912-345-678", "84912345678", "912345678").
 * Trả về null nếu không hợp lệ.
 */
export function normalizeVnPhone(input: string): string | null {
  let digits = input.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  else if (digits.includes('+')) return null;
  if (digits.startsWith('84') && digits.length === 11) digits = digits.slice(2);
  else if (digits.startsWith('0') && digits.length === 10) digits = digits.slice(1);
  else if (digits.length !== 9) return null;
  if (!/^[1-9]\d{8}$/.test(digits)) return null;
  return `+84${digits}`;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REFERRAL_CODE_RE = /^[a-z0-9]{4,12}$/;

/** Kiểm tra sớm ở trình duyệt để báo lỗi ngay; backend vẫn kiểm tra lại toàn bộ. */
export function validateCheckout(form: CheckoutForm, cart: CartState): CheckoutErrors {
  const errors: CheckoutErrors = {};
  if (cart.lines.length === 0) errors.items = 'Giỏ hàng đang trống.';
  const name = form.fullName.trim();
  if (name.length < 2 || name.length > 100) errors.fullName = 'Vui lòng nhập họ tên (2 đến 100 ký tự).';
  if (!normalizeVnPhone(form.phone)) errors.phone = 'Số điện thoại chưa đúng (ví dụ 0912 345 678).';
  if (!form.email.trim()) errors.email = 'Vui lòng nhập email để nhận thông báo đơn hàng.';
  else if (!EMAIL_RE.test(form.email.trim())) errors.email = 'Email chưa đúng định dạng.';
  if (!form.province.trim()) errors.province = 'Vui lòng nhập tỉnh, thành phố.';
  if (!form.ward.trim()) errors.ward = 'Vui lòng nhập phường, xã.';
  if (!form.addressLine.trim()) errors.addressLine = 'Vui lòng nhập số nhà, tên đường.';
  if (form.note.trim().length > 500) errors.note = 'Ghi chú tối đa 500 ký tự.';
  const code = form.referralCode.trim().toLowerCase();
  if (code && !REFERRAL_CODE_RE.test(code)) errors.referralCode = 'Mã giới thiệu gồm 4 đến 12 chữ thường hoặc số.';
  return errors;
}

/** Nội dung gửi tới POST /public/orders. Giá và tên sản phẩm KHÔNG gửi: backend lấy từ catalog. */
export interface PlaceOrderPayload {
  items: Array<{ productId: string; variantId?: string; quantity: number }>;
  paymentMethod: PaymentMethod;
  customer: {
    fullName: string; phone: string; email: string; province: string; ward: string; addressLine: string; marketingConsent: boolean;
  };
  referralCode?: string;
  /** Mã giảm giá khách đã áp; máy chủ kiểm tra lại với giá thật. */
  voucherCode?: string;
  cookie?: OrderCookie;
  /** Nguồn truy cập của lượt đang xem (facebook, google, direct...), chỉ để thống kê. */
  trafficSource?: string;
  note?: string;
}

export function buildOrderPayload(form: CheckoutForm, cart: CartState, referral: StoredReferral | null, voucherCode?: string | null, trafficSource?: string | null): PlaceOrderPayload {
  const email = form.email.trim();
  const note = form.note.trim();
  // Ô mã CTV được điền sẵn mã của link khách đã bấm: còn giữ nguyên thì không gửi như mã nhập tay (đơn vẫn tính "qua link", giữ kênh).
  const typed = form.referralCode.trim().toLowerCase();
  const code = referral && typed === referral.code.trim().toLowerCase() ? '' : typed;
  return {
    items: cart.lines.map((l) => ({ productId: l.productId, ...(l.variantId ? { variantId: l.variantId } : {}), quantity: l.quantity })),
    paymentMethod: form.paymentMethod,
    customer: {
      fullName: form.fullName.trim(),
      phone: form.phone.trim(),
      email,
      province: form.province.trim(),
      ward: form.ward.trim(),
      addressLine: form.addressLine.trim(),
      marketingConsent: form.marketingConsent,
    },
    ...(code ? { referralCode: code } : {}),
    ...(voucherCode ? { voucherCode } : {}),
    ...(referral ? { cookie: toOrderCookie(referral) } : {}),
    ...(trafficSource ? { trafficSource } : {}),
    ...(note ? { note } : {}),
  };
}

/**
 * Đổi lỗi kiểm tra dữ liệu của backend ([{ field: "customer.phone", messages: [...] }]) thành lỗi theo từng ô của form.
 * Trường không có ô tương ứng được gom vào `items` để vẫn hiển thị cho khách.
 */
export function mapServerFieldErrors(details: unknown): CheckoutErrors {
  const out: CheckoutErrors = {};
  if (!Array.isArray(details)) return out;
  for (const d of details as Array<{ field?: string; messages?: string[] }>) {
    if (!d?.field || !d.messages?.length) continue;
    const key = d.field.startsWith('customer.') ? d.field.slice('customer.'.length) : d.field;
    const target = (key in EMPTY_CHECKOUT ? key : 'items') as keyof CheckoutErrors;
    out[target] = out[target] ? `${out[target]} ${d.messages[0]}` : d.messages[0];
  }
  return out;
}

/** Mô tả thân thiện cho lỗi hết hàng (409) hoặc sản phẩm ngừng bán (422) mà backend trả kèm `details`. */
export function describeStockProblems(details: unknown, cart: CartState): string[] {
  if (!Array.isArray(details)) return [];
  const nameOf = (id: string) => cart.lines.find((l) => l.productId === id)?.name ?? 'Sản phẩm';
  const out: string[] = [];
  for (const d of details as Array<{ productId?: string; requested?: number; available?: number; reason?: string }>) {
    if (!d?.productId) continue;
    if (typeof d.available === 'number') out.push(`${nameOf(d.productId)}: chỉ còn ${d.available} (bạn chọn ${d.requested ?? '?'}).`);
    else if (d.reason) out.push(`${nameOf(d.productId)}: hiện không còn được bán.`);
  }
  return out;
}
