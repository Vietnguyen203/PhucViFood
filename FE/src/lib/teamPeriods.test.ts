import { describe, expect, it } from 'vitest';
import { percentToBps, teamPeriodLabel, teamPeriodOptions } from './teamPeriods';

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
