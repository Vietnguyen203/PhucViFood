// Hoa hồng của Team Kinh Doanh theo kỳ: admin đặt % từ đầu kỳ (tháng / quý / năm), hết kỳ chốt số tiền = doanh thu đơn hoàn tất x %.

export type TeamPeriodType = 'MONTH' | 'QUARTER' | 'YEAR';
export type TeamPeriodStatus = 'OPEN' | 'FINALIZED' | 'PAID';

/** Một kỳ (GET /team-periods hoặc /me/team-periods). Kỳ chưa chốt: số đơn, doanh thu tính đến hiện tại; `amount` null. */
export interface TeamPeriod {
  id: string; affiliateId: string; periodType: TeamPeriodType; label: string; periodStart: string; periodEnd: string;
  rateBps: number; status: TeamPeriodStatus; orderCount: number | null; revenue: number | null; amount: number | null;
  /** Chỉ admin: số tiền nếu chốt bây giờ (kỳ chưa chốt). */
  estimatedAmount?: number;
  revenueUnavailable: boolean; state: 'UPCOMING' | 'RUNNING' | 'ENDED'; canFinalize: boolean;
  finalizedAt: string | null; paidAt: string | null; paymentReference: string | null; note: string | null; createdAt: string;
}

export const TEAM_PERIOD_TYPE_LABEL: Record<TeamPeriodType, string> = { MONTH: 'Tháng', QUARTER: 'Quý', YEAR: 'Năm' };
export const TEAM_PERIOD_STATUS_LABEL: Record<TeamPeriodStatus, string> = { OPEN: 'Chưa chốt', FINALIZED: 'Đã chốt, chờ chi', PAID: 'Đã chi' };

const MONTHS: Record<TeamPeriodType, number> = { MONTH: 1, QUARTER: 3, YEAR: 12 };

/** Tên kỳ: "Tháng 12/2026", "Quý 1/2027", "Năm 2027" (cùng cách gọi với backend). */
export function teamPeriodLabel(type: TeamPeriodType, start: string): string {
  const y = start.slice(0, 4);
  const mo = Number(start.slice(5, 7));
  if (type === 'YEAR') return `Năm ${y}`;
  if (type === 'QUARTER') return `Quý ${Math.floor((mo - 1) / 3) + 1}/${y}`;
  return `Tháng ${mo}/${y}`;
}

/** Ngày đầu kỳ chứa ngày `today` (YYYY-MM-DD). */
function periodStartOf(type: TeamPeriodType, today: string): { y: number; m: number } {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  return { y, m: type === 'YEAR' ? 1 : type === 'QUARTER' ? m - ((m - 1) % 3) : m };
}

const iso = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}-01`;

/**
 * Các kỳ để admin chọn khi đặt kỳ mới: từ kỳ hiện tại trở đi (tháng: 12 kỳ, quý: 6, năm: 3), kèm vài kỳ trước đó
 * (lỡ quên đặt từ đầu). Mặc định nên chọn kỳ hiện tại.
 */
export function teamPeriodOptions(type: TeamPeriodType, today: string): Array<{ start: string; label: string; current: boolean }> {
  const { y, m } = periodStartOf(type, today);
  const [before, after] = type === 'MONTH' ? [2, 12] : type === 'QUARTER' ? [1, 6] : [1, 3];
  const out = [];
  for (let i = -before; i < after; i++) {
    const idx = (y * 12 + (m - 1)) + i * MONTHS[type];
    const start = iso(Math.floor(idx / 12), (idx % 12) + 1);
    out.push({ start, label: teamPeriodLabel(type, start), current: i === 0 });
  }
  return out;
}

/** "5" hoặc "5,5" (%) thành bps (500, 550); sai thì null. Cho phép 0 đến 100%, tối đa 2 chữ số thập phân. */
export function percentToBps(input: string): number | null {
  const t = input.trim().replace(',', '.');
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return null;
  const bps = Math.round(Number(t) * 100);
  return bps >= 0 && bps <= 10_000 ? bps : null;
}

/** Tình hình hoa hồng theo kỳ của một team (trang Hoa hồng team của admin). */
export interface TeamPeriodOverview {
  /** Kỳ đang chạy (nếu có nhiều thì kỳ bắt đầu sớm nhất). */
  running: TeamPeriod | null;
  /** Kỳ đã hết, chưa chốt. */
  due: TeamPeriod[];
  /** Kỳ đã chốt, chờ chi: số kỳ và tổng tiền. */
  unpaid: { count: number; amount: number };
  /** Có kỳ nào cho tới hiện tại hay chưa (chưa có thì nhắc admin đặt kỳ). */
  hasCurrentOrUpcoming: boolean;
}

/** Gom các kỳ (GET /team-periods, mọi team) theo team. Team chưa có kỳ nào vẫn có mục rỗng. */
export function overviewByTeam(teamIds: string[], periods: TeamPeriod[]): Map<string, TeamPeriodOverview> {
  const out = new Map<string, TeamPeriodOverview>();
  for (const id of teamIds) out.set(id, { running: null, due: [], unpaid: { count: 0, amount: 0 }, hasCurrentOrUpcoming: false });
  const sorted = [...periods].sort((a, b) => a.periodStart.localeCompare(b.periodStart));
  for (const p of sorted) {
    const o = out.get(p.affiliateId);
    if (!o) continue;
    if (p.status === 'OPEN' && p.state === 'RUNNING' && !o.running) o.running = p;
    if (p.status === 'OPEN' && p.state !== 'ENDED') o.hasCurrentOrUpcoming = true;
    if (p.canFinalize) o.due.push(p);
    if (p.status === 'FINALIZED') { o.unpaid.count += 1; o.unpaid.amount += p.amount ?? 0; }
  }
  return out;
}
