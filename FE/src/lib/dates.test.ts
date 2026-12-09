import { describe, expect, it } from 'vitest';
import { addDays, isoToVnDate, maskVnDate, vnDateToIso } from './dates';

describe('ngày kiểu Việt Nam', () => {
  it('YYYY-MM-DD ↔ dd/mm/yyyy', () => {
    expect(isoToVnDate('2026-12-09')).toBe('09/12/2026');
    expect(isoToVnDate('')).toBe('');
    expect(vnDateToIso('09/12/2026')).toBe('2026-12-09');
    expect(vnDateToIso('9/1/2026')).toBe('2026-01-09');
  });

  it('ngày không có thật hoặc sai dạng thì null', () => {
    for (const t of ['31/02/2026', '00/01/2026', '12/13/2026', '2026-12-09', '09/12/26', '']) expect(vnDateToIso(t)).toBeNull();
    expect(vnDateToIso('29/02/2028')).toBe('2028-02-29');
  });

  it('tự chèn dấu / khi gõ số', () => {
    expect(maskVnDate('09')).toBe('09');
    expect(maskVnDate('0912')).toBe('09/12');
    expect(maskVnDate('09122026')).toBe('09/12/2026');
    expect(maskVnDate('091220261')).toBe('09/12/2026');
    expect(maskVnDate('9/1/2026')).toBe('9/1/2026');
  });

  it('cộng trừ ngày qua tháng, năm', () => {
    expect(addDays('2026-12-09', -29)).toBe('2026-11-10');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});
