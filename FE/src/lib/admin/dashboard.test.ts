import { describe, expect, it } from 'vitest';
import { bankConfigured, chartBars, dayLabel, monthlyPoints, splitTodos, type ShopSetting } from './dashboard';

const d = (date: string, revenue: number, orders = revenue > 0 ? 1 : 0) => ({ date, orders, revenue });
const s = (key: string, value: ShopSetting['value']): ShopSetting => ({ key, value, description: null, updatedBy: null, updatedAt: null });

describe('chartBars', () => {
  it('cột cao nhất 100%, các cột khác theo tỷ lệ', () => {
    const bars = chartBars([d('2026-11-24', 100_000), d('2026-11-25', 50_000), d('2026-11-26', 200_000)]);
    expect(bars.map((b) => b.heightPct)).toEqual([50, 25, 100]);
    expect(bars.map((b) => b.label)).toEqual(['24/11/2026', '25/11/2026', '26/11/2026']);
  });
  it('ngày không có doanh thu là 0; ngày rất nhỏ vẫn thấy được (tối thiểu 3%)', () => {
    const bars = chartBars([d('2026-11-24', 0), d('2026-11-25', 1), d('2026-11-26', 1_000_000)]);
    expect(bars.map((b) => b.heightPct)).toEqual([0, 3, 100]);
  });
  it('toàn bộ bằng 0 hoặc rỗng: không chia cho 0', () => {
    expect(chartBars([d('2026-11-25', 0), d('2026-11-26', 0)]).map((b) => b.heightPct)).toEqual([0, 0]);
    expect(chartBars([])).toEqual([]);
  });
  it('giữ nguyên số đơn và doanh thu', () => {
    expect(chartBars([d('2026-11-26', 5_000, 3)])[0]).toMatchObject({ orders: 3, revenue: 5_000 });
  });
});

describe('monthlyPoints', () => {
  it('cộng đơn và doanh thu theo tháng, giữ thứ tự', () => {
    expect(monthlyPoints([
      { date: '2026-01-30', orders: 1, revenue: 100 }, { date: '2026-01-31', orders: 2, revenue: 50 }, { date: '2026-02-01', orders: 1, revenue: 10 },
    ])).toEqual([{ date: '2026-01-01', orders: 3, revenue: 150 }, { date: '2026-02-01', orders: 1, revenue: 10 }]);
  });
});

describe('dayLabel', () => {
  it('dd/mm/yyyy từ yyyy-mm-dd', () => expect(dayLabel('2026-01-05')).toBe('05/01/2026'));
});

describe('bankConfigured', () => {
  const full = [s('payment.bank_name', 'Vietcombank'), s('payment.bank_account_no', '0011000000000'), s('payment.bank_account_holder', 'CONG TY')];
  it('đủ ba trường thì đã cấu hình', () => expect(bankConfigured(full)).toBe(true));
  it('thiếu một trường, rỗng hoặc chưa có trong DB (null) thì chưa', () => {
    expect(bankConfigured(full.slice(0, 2))).toBe(false);
    expect(bankConfigured([...full.slice(0, 2), s('payment.bank_account_holder', '   ')])).toBe(false);
    expect(bankConfigured([...full.slice(0, 2), s('payment.bank_account_holder', null)])).toBe(false);
    expect(bankConfigured([])).toBe(false);
  });
});

describe('splitTodos', () => {
  it('tách mục có việc (giữ thứ tự), không có việc, đang tải; mục lỗi bỏ ra', () => {
    const r = splitTodos([
      { key: 'a', count: 0, loading: false },
      { key: 'b', count: 3, loading: false },
      { key: 'c', count: undefined, loading: true },
      { key: 'd', count: 1, loading: false },
      { key: 'e', count: undefined, loading: false },
    ]);
    expect(r.active.map((i) => i.key)).toEqual(['b', 'd']);
    expect(r.idle.map((i) => i.key)).toEqual(['a']);
    expect(r.loading).toBe(true);
  });
});
