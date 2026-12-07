import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import type { PayoutRequest } from '../payoutRequest';
import { affiliateColumns, commissionColumns, orderColumns, payoutColumns, payoutRequestColumns, productColumns } from './exportColumns';
import type { AdminAffiliate, AdminCommission, AdminOrder, AdminPayout, AdminProduct } from './types';
import { buildXlsx, type XlsxColumn } from './xlsx';

const order: AdminOrder = {
  id: 'o1', code: 'PV-261201-ABCD', customerId: 'c1', status: 'COMPLETED', paymentMethod: 'VNPAY', paymentStatus: 'PAID',
  subtotalAmount: 500_000, voucherCode: 'WELCOME10', discountAmount: 50_000, shippingFee: 0, totalAmount: 450_000,
  attribution: { affiliateId: 'a1', linkId: null, channelCode: 'facebook', referralCodeUsed: 'linh01', source: 'LINK', isSelfPurchase: false },
  shipping: { name: '=Nguyễn Văn A', phone: '+84912345678', province: 'Hà Nội', ward: 'Cầu Giấy', addressLine: '12 Trần Thái Tông' },
  customerNote: null, placedAt: '2026-12-01T03:30:00Z', paymentDueAt: null, deliveredAt: null, completedAt: null, cancelledAt: null, returnedAt: null,
  receivedBy: null, cancelReason: null,
};
const commission: AdminCommission = {
  id: 'c1', orderId: 'o1', orderCode: 'PV-1', affiliateId: 'a1', linkId: null, channelCode: null, rateBps: 1250, baseAmount: 450_000, amount: 56_250,
  status: 'CONFIRMED', confirmedAt: '2026-12-01T00:00:00Z', confirmedBy: null, paidAt: null, payoutId: null, cancelledAt: null, cancelReason: null, createdAt: '2026-12-01T00:00:00Z',
};
const payout: AdminPayout = { id: 'p1', affiliateId: 'a1', totalAmount: 148_000, adjustmentAmount: 0, paidAt: '2026-12-01T00:00:00Z', paymentReference: null, note: null, createdBy: null, createdAt: '2026-12-01T00:00:00Z' };
const affiliate: AdminAffiliate = {
  id: 'a1', userId: 'u1', fullName: 'Nguyễn Thị Linh', phone: '+84901000001', referralCode: 'linh01', status: 'ACTIVE', contractStart: null, contractEnd: null,
  commissionRateBps: null, bankName: null, bankAccountNo: null, bankAccountHolder: null, approvedAt: null, note: null, createdAt: '2026-12-01T00:00:00Z',
};
const product: AdminProduct = {
  id: 'p1', categoryId: null, category: null, name: 'Miến gà', slug: 'mien-ga', sku: null, description: null, unit: 'thùng', price: 500_000, originalPrice: null,
  discountPercent: null, imageUrl: null, stockQuantity: 12, isVisible: true, isFeatured: false, isCombo: false, comboItems: [], createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z',
};
const request: PayoutRequest = {
  id: 'r1', affiliateId: 'a1', amount: 113_000, status: 'REJECTED', note: null, bank: { name: 'VCB', accountNo: '001', accountHolder: 'A' },
  rejectReason: 'Thiếu', handledAt: '2026-12-01T00:00:00Z', payoutId: null, createdAt: '2026-12-01T00:00:00Z', affiliate: null,
};

const nameOf = (id: string) => (id === 'a1' ? 'Nguyễn Thị Linh' : id);
const tables: Array<[string, XlsxColumn<never>[], unknown]> = [
  ['đơn hàng', orderColumns as XlsxColumn<never>[], order],
  ['hoa hồng', commissionColumns(nameOf) as XlsxColumn<never>[], commission],
  ['đợt chi trả', payoutColumns(nameOf) as XlsxColumn<never>[], payout],
  ['cộng tác viên', affiliateColumns as XlsxColumn<never>[], affiliate],
  ['sản phẩm', productColumns as XlsxColumn<never>[], product],
  ['yêu cầu rút', payoutRequestColumns as XlsxColumn<never>[], request],
];

describe('cột Excel của các bảng', () => {
  it.each(tables)('%s: tiêu đề không trùng, mọi ô lấy được giá trị kể cả khi thiếu dữ liệu tùy chọn', (_n, cols, row) => {
    const headers = cols.map((c) => c.header);
    expect(new Set(headers).size).toBe(headers.length);
    for (const c of cols) expect(() => c.value(row as never), c.header).not.toThrow();
  });
});

describe('file .xlsx tạo ra mở lại được và đúng nội dung', () => {
  it('tiêu đề, số là số, ngày theo giờ Việt Nam, chặn công thức, tên CTV thay cho mã', async () => {
    const blob = await buildXlsx('Đơn hàng', orderColumns, [order]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await blob.arrayBuffer());
    const ws = wb.getWorksheet('Đơn hàng')!;
    expect(ws.getRow(1).getCell(1).value).toBe('Mã đơn');
    const row = ws.getRow(2);
    const at = (header: string) => row.getCell(orderColumns.findIndex((c) => c.header === header) + 1).value;
    expect(at('Mã đơn')).toBe('PV-261201-ABCD');
    expect(at('Đặt lúc')).toBe('2026-12-01 10:30');
    expect(at('Tổng (VND)')).toBe(450_000);
    expect(at('Giảm (VND)')).toBe(50_000);
    expect(at('Khách')).toBe("'=Nguyễn Văn A"); // không thành công thức
    expect(at('Trạng thái')).toBe('Hoàn tất');
    expect(ws.rowCount).toBe(2);

    const cb = await buildXlsx('Hoa hồng', commissionColumns(nameOf), [commission]);
    const wb2 = new ExcelJS.Workbook();
    await wb2.xlsx.load(await cb.arrayBuffer());
    const r2 = wb2.getWorksheet('Hoa hồng')!.getRow(2);
    expect(r2.getCell(2).value).toBe('Nguyễn Thị Linh');
    expect(r2.getCell(5).value).toBe(12.5); // tỷ lệ %
  });
});
