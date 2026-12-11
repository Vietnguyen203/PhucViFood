import { describe, expect, it } from 'vitest';
import { overviewByTeam, percentToBps, teamPeriodLabel, teamPeriodOptions, type TeamPeriod } from './teamPeriods';

describe('kỳ hoa hồng của team', () => {
  it('tên kỳ theo tháng / quý / năm', () => {
    expect(teamPeriodLabel('MONTH', '2026-12-01')).toBe('Tháng 12/2026');
    expect(teamPeriodLabel('QUARTER', '2027-07-01')).toBe('Quý 3/2027');
    expect(teamPeriodLabel('YEAR', '2027-01-01')).toBe('Năm 2027');
  });

  it('danh sách kỳ để chọn: kỳ hiện tại được đánh dấu, qua năm đúng', () => {
    const months = teamPeriodOptions('MONTH', '2026-12-10');
    expect(months[0].start).toBe('2026-10-01');
    expect(months.find((o) => o.current)?.start).toBe('2026-12-01');
    expect(months[3].start).toBe('2027-01-01');
    const quarters = teamPeriodOptions('QUARTER', '2026-12-10');
    expect(quarters.map((o) => o.start).slice(0, 3)).toEqual(['2026-07-01', '2026-10-01', '2027-01-01']);
    expect(quarters.find((o) => o.current)?.label).toBe('Quý 4/2026');
    expect(teamPeriodOptions('YEAR', '2026-12-10').map((o) => o.start)).toEqual(['2025-01-01', '2026-01-01', '2027-01-01', '2028-01-01']);
  });

  it('đổi % thành bps', () => {
    expect(percentToBps('5')).toBe(500);
    expect(percentToBps('5,5')).toBe(550);
    expect(percentToBps('100')).toBe(10000);
    expect(percentToBps('101')).toBeNull();
    expect(percentToBps('abc')).toBeNull();
    expect(percentToBps('')).toBeNull();
  });
});

describe('gom kỳ theo team', () => {
  const base: TeamPeriod = {
    id: 'p', affiliateId: 'A', periodType: 'MONTH', label: 'Tháng 12/2026', periodStart: '2026-12-01', periodEnd: '2026-12-31', rateBps: 500,
    status: 'OPEN', orderCount: 0, revenue: 0, amount: null, revenueUnavailable: false, state: 'RUNNING', canFinalize: false,
    finalizedAt: null, paidAt: null, paymentReference: null, note: null, createdAt: '2026-12-01T00:00:00Z',
  };
  it('tách kỳ đang chạy, kỳ cần chốt và kỳ chờ chi; team chưa có kỳ vẫn có mục rỗng', () => {
    const m = overviewByTeam(['A', 'B'], [
      { ...base, id: '1' },
      { ...base, id: '2', label: 'Tháng 11/2026', periodStart: '2026-11-01', state: 'ENDED', canFinalize: true },
      { ...base, id: '3', label: 'Tháng 10/2026', periodStart: '2026-10-01', state: 'ENDED', status: 'FINALIZED', amount: 16500 },
      { ...base, id: '4', label: 'Tháng 9/2026', periodStart: '2026-09-01', state: 'ENDED', status: 'PAID', amount: 1000 },
      { ...base, id: '5', affiliateId: 'X' },
    ]);
    const a = m.get('A')!;
    expect(a.running?.id).toBe('1');
    expect(a.due.map((p) => p.id)).toEqual(['2']);
    expect(a.unpaid).toEqual({ count: 1, amount: 16500 });
    expect(a.hasCurrentOrUpcoming).toBe(true);
    expect(m.get('B')).toEqual({ running: null, due: [], unpaid: { count: 0, amount: 0 }, hasCurrentOrUpcoming: false });
    expect(m.has('X')).toBe(false);
  });
});
