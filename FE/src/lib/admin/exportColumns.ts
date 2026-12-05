// Cột Excel cho từng bảng quản trị. Thuần dữ liệu (không gọi API) để dễ kiểm thử.
import type { PayoutRequest } from '../payoutRequest';
import { PAYOUT_REQUEST_STATUS_LABEL } from '../payoutRequest';
import type { AdminAffiliate, AdminCommission, AdminOrder, AdminPayout, AdminProduct } from './types';
import { AFFILIATE_STATUS_LABEL, COMMISSION_STATUS_LABEL, ORDER_STATUS_LABEL, PAYMENT_METHOD_LABEL, PAYMENT_STATUS_LABEL } from './types';
import type { XlsxColumn } from './xlsx';

const label = (map: Record<string, string>, key: string | null | undefined) => (key ? map[key] ?? key : '');
const pct = (bps: number | null | undefined) => (bps === null || bps === undefined ? '' : bps / 100);

export const orderColumns: XlsxColumn<AdminOrder>[] = [
  { header: 'Mã đơn', width: 18, value: (o) => o.code },
  { header: 'Đặt lúc', width: 18, kind: 'datetime', value: (o) => o.placedAt },
  { header: 'Trạng thái', width: 16, value: (o) => label(ORDER_STATUS_LABEL, o.status) },
  { header: 'Thanh toán', width: 14, value: (o) => label(PAYMENT_METHOD_LABEL, o.paymentMethod) },
  { header: 'Tình trạng thanh toán', width: 20, value: (o) => label(PAYMENT_STATUS_LABEL, o.paymentStatus) },
  { header: 'Khách', width: 24, value: (o) => o.shipping.name },
  { header: 'SĐT', width: 15, value: (o) => o.shipping.phone },
  { header: 'Tỉnh/Thành', width: 20, value: (o) => o.shipping.province },
  { header: 'Phường/Xã', width: 20, value: (o) => o.shipping.ward },
  { header: 'Địa chỉ', width: 32, value: (o) => o.shipping.addressLine },
  { header: 'Tạm tính (VND)', width: 15, kind: 'money', value: (o) => o.subtotalAmount },
  { header: 'Mã giảm giá', width: 14, value: (o) => o.voucherCode ?? '' },
  { header: 'Giảm (VND)', width: 13, kind: 'money', value: (o) => o.discountAmount ?? 0 },
  { header: 'Phí ship (VND)', width: 13, kind: 'money', value: (o) => o.shippingFee },
  { header: 'Tổng (VND)', width: 15, kind: 'money', value: (o) => o.totalAmount },
  { header: 'Mã CTV đã nhập', width: 15, value: (o) => o.attribution.referralCodeUsed ?? '' },
  { header: 'Kênh CTV', width: 12, value: (o) => o.attribution.channelCode ?? '' },
  { header: 'CTV tự mua', width: 11, value: (o) => (o.attribution.isSelfPurchase ? 'Có' : '') },
  { header: 'Ghi chú khách', width: 28, value: (o) => o.customerNote ?? '' },
  { header: 'Giao xong lúc', width: 18, kind: 'datetime', value: (o) => o.deliveredAt },
  { header: 'Hoàn tất lúc', width: 18, kind: 'datetime', value: (o) => o.completedAt },
  { header: 'Hủy/trả lúc', width: 18, kind: 'datetime', value: (o) => o.cancelledAt ?? o.returnedAt },
  { header: 'Lý do hủy/trả', width: 26, value: (o) => o.cancelReason ?? '' },
];

export const commissionColumns = (nameOf: (id: string) => string): XlsxColumn<AdminCommission>[] => [
  { header: 'Mã đơn', width: 18, value: (c) => c.orderCode },
  { header: 'Cộng tác viên', width: 24, value: (c) => nameOf(c.affiliateId) },
  { header: 'Kênh', width: 12, value: (c) => c.channelCode ?? '' },
  { header: 'Giá trị tính (VND)', width: 16, kind: 'money', value: (c) => c.baseAmount },
  { header: 'Tỷ lệ (%)', width: 10, kind: 'percent', value: (c) => pct(c.rateBps) },
  { header: 'Hoa hồng (VND)', width: 15, kind: 'money', value: (c) => c.amount },
  { header: 'Trạng thái', width: 14, value: (c) => label(COMMISSION_STATUS_LABEL, c.status) },
  { header: 'Tạo lúc', width: 18, kind: 'datetime', value: (c) => c.createdAt },
  { header: 'Xác nhận lúc', width: 18, kind: 'datetime', value: (c) => c.confirmedAt },
  { header: 'Chi trả lúc', width: 18, kind: 'datetime', value: (c) => c.paidAt },
  { header: 'Khoản trừ (VND)', width: 15, kind: 'money', value: (c) => c.adjustment?.amount ?? '' },
  { header: 'Lý do hủy', width: 26, value: (c) => c.cancelReason ?? '' },
];

export const payoutColumns = (nameOf: (id: string) => string): XlsxColumn<AdminPayout>[] => [
  { header: 'Chi lúc', width: 18, kind: 'datetime', value: (p) => p.paidAt },
  { header: 'Cộng tác viên', width: 24, value: (p) => nameOf(p.affiliateId) },
  { header: 'Thực chuyển (VND)', width: 16, kind: 'money', value: (p) => p.totalAmount },
  { header: 'Đã trừ (VND)', width: 14, kind: 'money', value: (p) => p.adjustmentAmount },
  { header: 'Mã giao dịch', width: 20, value: (p) => p.paymentReference ?? '' },
  { header: 'Ghi chú', width: 30, value: (p) => p.note ?? '' },
];

export const affiliateColumns: XlsxColumn<AdminAffiliate>[] = [
  { header: 'Họ tên', width: 24, value: (a) => a.fullName },
  { header: 'Mã giới thiệu', width: 14, value: (a) => a.referralCode },
  { header: 'SĐT', width: 15, value: (a) => a.phone },
  { header: 'Trạng thái', width: 16, value: (a) => label(AFFILIATE_STATUS_LABEL, a.status) },
  { header: 'Tỷ lệ (%)', width: 10, kind: 'percent', value: (a) => pct(a.commissionRateBps) },
  { header: 'Hợp đồng từ', width: 18, kind: 'datetime', value: (a) => a.contractStart },
  { header: 'Hợp đồng đến', width: 18, kind: 'datetime', value: (a) => a.contractEnd },
  { header: 'Ngân hàng', width: 18, value: (a) => a.bankName ?? '' },
  { header: 'Số tài khoản', width: 18, value: (a) => a.bankAccountNo ?? '' },
  { header: 'Chủ tài khoản', width: 22, value: (a) => a.bankAccountHolder ?? '' },
  { header: 'Đăng ký lúc', width: 18, kind: 'datetime', value: (a) => a.createdAt },
  { header: 'Duyệt lúc', width: 18, kind: 'datetime', value: (a) => a.approvedAt },
  { header: 'Ghi chú', width: 26, value: (a) => a.note ?? '' },
];

export const productColumns: XlsxColumn<AdminProduct>[] = [
  { header: 'Tên sản phẩm', width: 30, value: (p) => p.name },
  { header: 'SKU', width: 14, value: (p) => p.sku ?? '' },
  { header: 'Danh mục', width: 18, value: (p) => p.category?.name ?? '' },
  { header: 'Quy cách', width: 14, value: (p) => p.unit ?? '' },
  { header: 'Giá bán (VND)', width: 14, kind: 'money', value: (p) => p.price },
  { header: 'Giá gốc (VND)', width: 14, kind: 'money', value: (p) => p.originalPrice ?? '' },
  { header: 'Tồn kho', width: 10, kind: 'int', value: (p) => p.stockQuantity },
  { header: 'Đang hiện', width: 10, value: (p) => (p.isVisible ? 'Có' : 'Không') },
  { header: 'Nổi bật', width: 10, value: (p) => (p.isFeatured ? 'Có' : 'Không') },
  { header: 'Đường dẫn', width: 30, value: (p) => `/products/${p.slug}` },
  { header: 'Tạo lúc', width: 18, kind: 'datetime', value: (p) => p.createdAt },
];

export const payoutRequestColumns: XlsxColumn<PayoutRequest>[] = [
  { header: 'Gửi lúc', width: 18, kind: 'datetime', value: (r) => r.createdAt },
  { header: 'Cộng tác viên', width: 24, value: (r) => r.affiliate?.fullName ?? '' },
  { header: 'Mã giới thiệu', width: 14, value: (r) => r.affiliate?.referralCode ?? '' },
  { header: 'Số dư lúc gửi (VND)', width: 17, kind: 'money', value: (r) => r.amount },
  { header: 'Ngân hàng', width: 18, value: (r) => r.bank.name },
  { header: 'Số tài khoản', width: 18, value: (r) => r.bank.accountNo },
  { header: 'Chủ tài khoản', width: 22, value: (r) => r.bank.accountHolder },
  { header: 'Trạng thái', width: 14, value: (r) => PAYOUT_REQUEST_STATUS_LABEL[r.status] ?? r.status },
  { header: 'Xử lý lúc', width: 18, kind: 'datetime', value: (r) => r.handledAt },
  { header: 'Lý do từ chối', width: 26, value: (r) => r.rejectReason ?? '' },
  { header: 'Lời nhắn CTV', width: 26, value: (r) => r.note ?? '' },
];
