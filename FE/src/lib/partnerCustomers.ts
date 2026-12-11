import { topWithOther } from './charts';

/** Một khách của CTV: chỉ tên viết tắt và tỉnh/thành (không SĐT, địa chỉ), số đơn hợp lệ qua link của CTV. */
/** Khách của CTV. CTV: tên viết tắt và tỉnh/thành. Team kinh doanh: thêm họ tên đầy đủ, SĐT, địa chỉ theo đơn gần nhất. */
export interface PartnerCustomer { name: string; province: string; orders: number; firstOrderAt: string; lastOrderAt: string; phone?: string; ward?: string; addressLine?: string }

export type CustomerInterval = 'day' | 'month';

export interface PartnerCustomerSummary {
  interval: CustomerInterval;
  totals: { customers: number; returning: number; oneTime: number };
  timeline: Array<{ period: string; newCustomers: number }>;
  byProvince: Array<{ province: string; customers: number }>;
  topCustomers: PartnerCustomer[];
}

/** Biểu đồ tỉnh/thành hiện tối đa chừng này dòng, còn lại gộp "Tỉnh khác". */
export const MAX_PROVINCES = 8;

/** Gộp tỉnh ít khách thành một dòng "Tỉnh khác" để biểu đồ gọn. */
export function provinceRows(rows: PartnerCustomerSummary['byProvince']): Array<{ province: string; customers: number }> {
  return topWithOther(rows, (r) => r.customers, MAX_PROVINCES - 1, (rest) => ({ province: `Tỉnh khác (${rest.length})`, customers: rest.reduce((n, r) => n + r.customers, 0) }));
}

/** Chiều cao cột (%) của biểu đồ khách mới; cột có giá trị luôn cao ít nhất 3% để còn thấy. */
export function barHeights(values: number[]): number[] {
  const max = Math.max(0, ...values);
  return values.map((v) => (max === 0 || v <= 0 ? 0 : Math.max(3, Math.round((v / max) * 100))));
}
