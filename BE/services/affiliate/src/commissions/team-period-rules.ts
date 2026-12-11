// Quy tắc kỳ hoa hồng của Team Kinh Doanh (thuần hàm để dễ kiểm thử).
import type { TeamPeriodType } from '@phucvi/shared-library/contracts';

const MONTHS: Record<TeamPeriodType, number> = { MONTH: 1, QUARTER: 3, YEAR: 12 };

/**
 * Khoảng ngày của kỳ bắt đầu từ `start` (YYYY-MM-DD, giờ Việt Nam), gồm cả ngày cuối.
 * Ngày bắt đầu phải đúng đầu kỳ: ngày 1 của tháng; quý bắt đầu tháng 1, 4, 7, 10; năm bắt đầu 1/1. Sai thì null.
 */
export function periodRange(type: TeamPeriodType, start: string): { start: string; end: string } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(start);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 2000 || y > 2100 || mo < 1 || mo > 12 || d !== 1) return null;
  if (type === 'QUARTER' && (mo - 1) % 3 !== 0) return null;
  if (type === 'YEAR' && mo !== 1) return null;
  const endExclusive = new Date(Date.UTC(y, mo - 1 + MONTHS[type], 1));
  const end = new Date(endExclusive.getTime() - 86_400_000).toISOString().slice(0, 10);
  return { start, end };
}

/** Tên kỳ hiển thị: "Tháng 12/2026", "Quý 1/2027", "Năm 2027". */
export function periodLabel(type: TeamPeriodType, start: string): string {
  const y = start.slice(0, 4);
  const mo = Number(start.slice(5, 7));
  if (type === 'YEAR') return `Năm ${y}`;
  if (type === 'QUARTER') return `Quý ${Math.floor((mo - 1) / 3) + 1}/${y}`;
  return `Tháng ${mo}/${y}`;
}

/** Hai kỳ (ngày bắt đầu, ngày cuối, gồm cả hai đầu) có chồng nhau không. */
export const periodsOverlap = (a: { start: string; end: string }, b: { start: string; end: string }): boolean => a.start <= b.end && b.start <= a.end;

/** Chỉ chốt được khi kỳ đã kết thúc (hôm nay theo giờ Việt Nam đã qua ngày cuối của kỳ). */
export const canFinalize = (periodEnd: string, todayVn: string): boolean => todayVn > periodEnd;
