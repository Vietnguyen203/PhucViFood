import type { ComboItem } from './combo';
import type { QuantityDiscount } from './quantityDiscount';
// Kiểu dữ liệu trả về từ API công khai của backend (qua gateway). Tiền là số nguyên VND.

export interface Category { id: string; name: string; slug: string; /** Ảnh đại diện (có ở danh sách công khai); chưa có thì null. */ imageUrl?: string | null }

export interface Product {
  id: string;
  name: string;
  slug: string;
  sku: string | null;
  description: string | null;
  /** Quy cách bán, vd "hộp 500g". */
  unit: string | null;
  price: number;
  originalPrice: number | null;
  /** Phần trăm giảm so với giá gốc; 0 nếu không giảm. */
  discountPercent: number;
  imageUrl: string | null;
  /** Ảnh phụ theo thứ tự hiển thị (API cũ chưa có). */
  galleryUrls?: string[];
  /** Link video của sản phẩm (dán trong form sản phẩm). */
  videoUrls?: string[];
  /** Giảm theo số lượng (gộp mọi phân loại), sắp theo số lượng tăng dần; API cũ chưa có. */
  quantityDiscounts?: QuantityDiscount[];
  inStock: boolean;
  category?: Category;
  /** Combo / set quà và các món bên trong (API cũ chưa có thì coi như sản phẩm thường). */
  isCombo?: boolean;
  comboItems?: ComboItem[];
  /** Nhóm lựa chọn (màu, cỡ...) và các tổ hợp có bán, mỗi tổ hợp một giá. Rỗng/không có = sản phẩm không có lựa chọn. */
  options?: ProductOption[];
  variants?: ProductVariant[];
}

/** Một nhóm lựa chọn, vd "Màu sắc"; mỗi giá trị có thể có ảnh riêng. */
export interface ProductOption { name: string; values: Array<{ name: string; imageUrl: string | null }> }
/** Một tổ hợp lựa chọn (vd Tím + 16mm) với giá riêng; optionValues theo đúng thứ tự nhóm. */
export interface ProductVariant { id: string; optionValues: string[]; price: number; originalPrice: number | null; discountPercent: number; sku: string | null }

export type PaymentMethod = 'COD' | 'BANK_QR' | 'VNPAY';
export type OrderStatus = 'PLACED' | 'CONFIRMED' | 'SHIPPING' | 'DELIVERED' | 'COMPLETED' | 'CANCELLED' | 'RETURNED';
export type PaymentStatus = 'PENDING' | 'UNPAID' | 'PAID' | 'REFUNDED';

export interface OrderItem { productId: string; variantId?: string | null; variantName?: string | null; name: string; unitPrice: number; quantity: number; lineTotal: number }

export interface TransferInstructions {
  bankName: string;
  accountNo: string;
  accountHolder: string;
  amount: number;
  /** Nội dung chuyển khoản = mã đơn. */
  content: string;
  /** Quá hạn này chưa thanh toán thì đơn tự bị hủy. */
  dueAt: string | null;
}

/** Đơn hàng như khách thấy (tra cứu bằng mã đơn + SĐT). */
export interface PublicOrder {
  code: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  subtotalAmount: number;
  /** Mã giảm giá đã dùng và số tiền đã giảm vào giá sản phẩm (đơn cũ có thể thiếu hai trường này). */
  voucherCode?: string | null;
  discountAmount?: number;
  shippingFee: number;
  totalAmount: number;
  shipping: { name: string; phone: string; province: string; ward: string; addressLine: string };
  placedAt: string;
  deliveredAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  items?: OrderItem[];
  history?: Array<{ status: OrderStatus; at: string }>;
  /** Lúc Phúc Vị ghi nhận đã nhận tiền (chỉ có khi phản hồi kèm lịch sử). */
  paidAt?: string | null;
  transferInstructions?: TransferInstructions;
  /** Đơn thanh toán VNPay chưa trả: khách thanh toán (lại) đến hết hạn. */
  onlinePayment?: { provider: 'VNPAY'; dueAt: string | null };
  /** Chỉ có ở phản hồi đặt hàng đơn VNPay: link sang cổng thanh toán. */
  paymentUrl?: string;
  /** Chỉ có ở phản hồi đặt hàng: true nếu là đơn cũ được trả lại do gửi lặp cùng Idempotency-Key. */
  replayed?: boolean;
}

/** Cookie ghi nhận link CTV do API click trả về (kênh có thể null khi link không kèm kênh). */
export interface ReferralCookie { code: string; channelCode: string | null; clickedAt: string; maxAgeDays: number }

/** Dạng cookie API đặt hàng nhận: kênh bỏ trống thì không gửi. */
export interface OrderCookie { code: string; channelCode?: string; clickedAt: string; maxAgeDays: number }
