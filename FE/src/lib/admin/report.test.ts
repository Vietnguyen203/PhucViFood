import { describe, expect, it } from 'vitest';
import { affiliatesCsv, csvCell, dailyCsv, periodOf, productsCsv, viewedProducts, viewedProductsCsv, vnToday, type CommissionReport, type SalesReport } from './report';

// 2026-03-15 22:00 UTC = 2026-03-16 05:00 giờ Việt Nam
const NOW = new Date('2026-03-15T22:00:00Z');

describe('ngày Việt Nam', () => {
  it('lấy theo giờ Việt Nam, không phải UTC', () => {
    expect(vnToday(NOW)).toBe('2026-03-16');
  });
});

describe('xuất CSV', () => {
  it('bao ô có dấu phẩy, nháy kép, xuống dòng', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('nói "hay"')).toBe('"nói ""hay"""');
    expect(csvCell('bình thường')).toBe('bình thường');
    expect(csvCell(1234)).toBe('1234');
  });
  it('chặn công thức Excel nhưng giữ số âm', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+cmd')).toBe("'+cmd");
    expect(csvCell('-5')).toBe('-5');
  });
  const report = {
    range: { from: '2026-03-01', to: '2026-03-02', days: 2 },
    totals: { orders: 3, revenue: 600_000, averageOrderValue: 200_000, shippingRevenue: 0, viaAffiliate: { orders: 1, revenue: 100_000 } },
    byStatus: {}, byPayment: [],
    daily: [{ date: '2026-03-01', orders: 1, revenue: 100_000 }, { date: '2026-03-02', orders: 2, revenue: 500_000 }],
    topProducts: [{ productId: 'p', name: 'Khô cá, loại 1', quantity: 4, revenue: 400_000 }],
  } as unknown as SalesReport;
  it('CSV theo ngày có BOM, tiêu đề, từng ngày và dòng tổng', () => {
    const csv = dailyCsv(report);
    expect(csv.startsWith('﻿')).toBe(true);
    expect(csv.split('\r\n').filter(Boolean)).toEqual(['﻿Ngày,Số đơn,Doanh thu (VND)', '2026-03-01,1,100000', '2026-03-02,2,500000', 'Tổng,3,600000']);
  });
  it('CSV sản phẩm bao tên có dấu phẩy', () => {
    expect(productsCsv(report).split('\r\n')[1]).toBe('"Khô cá, loại 1",4,400000');
  });
});

describe('sản phẩm được xem nhiều nhất', () => {
  const report = { range: { from: '2026-03-01', to: '2026-03-16' }, products: [
    { productId: 'p1aaaaaaaa', views: 20, viewers: 2, addToCart: 1 },
    { productId: 'p2bbbbbbbb', views: 3, viewers: 3, addToCart: 0 },
  ] };
  it('ghép tên theo mã; không tìm thấy thì ghi đã xóa kèm mã rút gọn', () => {
    const rows = viewedProducts(report, new Map([['p1aaaaaaaa', 'Khô cá, loại 1']]));
    expect(rows.map((r) => r.name)).toEqual(['Khô cá, loại 1', 'Sản phẩm đã xóa (p2bbbbbb)']);
  });
  it('CSV có BOM, tiêu đề và bao tên có dấu phẩy', () => {
    const csv = viewedProductsCsv(viewedProducts(report, new Map([['p1aaaaaaaa', 'Khô cá, loại 1']])));
    expect(csv.startsWith('\uFEFFSản phẩm,Lượt xem,Người xem,Thêm giỏ\r\n')).toBe(true);
    expect(csv.split('\r\n')[1]).toBe('"Khô cá, loại 1",20,2,1');
  });
});

describe('CSV cộng tác viên', () => {
  it('có BOM, tiêu đề; tên null dùng id; tên có dấu phẩy được bao', () => {
    const r = { topAffiliates: [
      { affiliateId: 'a1', fullName: 'Nguyễn, Linh', referralCode: 'linh01', commissions: 2, baseAmount: 1000, amount: 100 },
      { affiliateId: 'a2', fullName: null, referralCode: null, commissions: 1, baseAmount: 500, amount: 50 },
    ] } as unknown as CommissionReport;
    expect(affiliatesCsv(r).split('\r\n').filter(Boolean)).toEqual([
      '\uFEFFCộng tác viên,Mã giới thiệu,Số khoản,Doanh số (VND),Hoa hồng (VND)',
      '"Nguyễn, Linh",linh01,2,1000,100',
      'a2,,1,500,50',
    ]);
  });
});

describe('kỳ xem nhanh Ngày / Tuần / Tháng (giờ Việt Nam)', () => {
  const fri = new Date('2026-12-10T18:00:00Z'); // 01:00 thứ Sáu 11/12/2026 giờ Việt Nam

  it('ngày: hôm nay, hôm qua, các ngày trước', () => {
    expect(periodOf('day', 0, fri)).toEqual({ from: '2026-12-11', to: '2026-12-11', label: 'Hôm nay, 11/12/2026' });
    expect(periodOf('day', -1, fri)).toMatchObject({ from: '2026-12-10', to: '2026-12-10', label: 'Hôm qua, 10/12/2026' });
    expect(periodOf('day', -11, fri)).toMatchObject({ from: '2026-11-30', label: '30/11/2026' });
  });
  it('kỳ năm: năm nay tính đến hôm nay, năm trước đủ 12 tháng', () => {
    const fri = new Date('2026-12-11T03:00:00Z');
    expect(periodOf('year', 0, fri)).toEqual({ from: '2026-01-01', to: '2026-12-11', label: 'Năm nay: 2026' });
    expect(periodOf('year', -1, fri)).toEqual({ from: '2025-01-01', to: '2025-12-31', label: 'Năm trước: 2025' });
    expect(periodOf('year', -2, fri)).toMatchObject({ label: 'Năm: 2024' });
  });

  it('tuần từ thứ Hai; tuần này tính đến hôm nay; Chủ nhật vẫn thuộc tuần đó', () => {
    expect(periodOf('week', 0, fri)).toEqual({ from: '2026-12-07', to: '2026-12-11', label: 'Tuần này: 07/12 – 13/12/2026' });
    expect(periodOf('week', -1, fri)).toEqual({ from: '2026-11-30', to: '2026-12-06', label: 'Tuần trước: 30/11 – 06/12/2026' });
    expect(periodOf('week', 0, new Date('2026-12-13T10:00:00Z'))).toMatchObject({ from: '2026-12-07', to: '2026-12-13' });
    expect(periodOf('week', 0, new Date('2026-12-14T01:00:00Z'))).toMatchObject({ from: '2026-12-14', to: '2026-12-14' });
  });

  it('tháng: tháng này đến hôm nay, tháng trước đủ tháng, qua năm; kỳ sau coi như kỳ hiện tại', () => {
    expect(periodOf('month', 0, fri)).toEqual({ from: '2026-12-01', to: '2026-12-11', label: 'Tháng này: 12/2026' });
    expect(periodOf('month', -1, fri)).toEqual({ from: '2026-11-01', to: '2026-11-30', label: 'Tháng trước: 11/2026' });
    expect(periodOf('month', -10, fri)).toMatchObject({ from: '2026-02-01', to: '2026-02-28', label: 'Tháng: 02/2026' });
    expect(periodOf('month', -12, fri)).toMatchObject({ from: '2025-12-01', to: '2025-12-31' });
    expect(periodOf('month', 3, fri)).toEqual(periodOf('month', 0, fri));
  });
});
