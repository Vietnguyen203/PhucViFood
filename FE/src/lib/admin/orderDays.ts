/**
 * Nhóm đơn theo ngày đặt (giờ Việt Nam) để bảng Đơn hàng chen dòng tiêu đề ngày.
 * Việt Nam dùng UTC+7 quanh năm (không đổi giờ mùa hè) nên cộng 7 giờ là đủ, không phụ thuộc múi giờ máy.
 */
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

const pad = (n: number) => String(n).padStart(2, '0');
/** Date "giả" mà các trường UTC của nó là giờ Việt Nam. */
const vnClock = (iso: string) => new Date(new Date(iso).getTime() + VN_OFFSET_MS);

/** Khóa ngày theo giờ Việt Nam, dạng yyyy-mm-dd. */
export function vnDayKey(iso: string): string {
  return vnClock(iso).toISOString().slice(0, 10);
}

/** Giờ đặt theo giờ Việt Nam, dạng HH:mm:ss. */
export function vnTime(iso: string): string {
  const d = vnClock(iso);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

/** Nhãn ngày: "Thứ Tư, 09/12/2026", thêm "Hôm nay · " / "Hôm qua · " khi đúng. */
export function vnDayLabel(key: string, now: Date = new Date()): string {
  const [y, m, d] = key.split('-').map(Number);
  const day = new Date(Date.UTC(y, m - 1, d));
  const base = `${WEEKDAYS[day.getUTCDay()]}, ${pad(d)}/${pad(m)}/${y}`;
  const today = vnDayKey(now.toISOString());
  const yesterday = vnDayKey(new Date(now.getTime() - DAY_MS).toISOString());
  return key === today ? `Hôm nay · ${base}` : key === yesterday ? `Hôm qua · ${base}` : base;
}

export interface DayGroup<T> {
  key: string;
  items: T[];
  /** Ngày này có thể còn đơn ở trang khác (nhóm đầu khi không phải trang 1, nhóm cuối khi chưa phải trang cuối). */
  partial: boolean;
}

/**
 * Gom các đơn liền nhau cùng ngày, giữ nguyên thứ tự server trả về (đã sắp theo thời điểm đặt).
 * `page`/`totalPages` để đánh dấu nhóm bị cắt sang trang khác.
 */
export function groupByDay<T>(items: T[], placedAt: (item: T) => string, page = 1, totalPages = 1): DayGroup<T>[] {
  const groups: DayGroup<T>[] = [];
  for (const item of items) {
    const key = vnDayKey(placedAt(item));
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(item);
    else groups.push({ key, items: [item], partial: false });
  }
  if (groups.length > 0) {
    if (page > 1) groups[0].partial = true;
    if (page < totalPages) groups[groups.length - 1].partial = true;
  }
  return groups;
}

/** Chỉ nhóm theo ngày khi danh sách đang sắp theo thời điểm đặt (mặc định mới nhất trước). */
export const isSortedByPlacedAt = (sort?: string) => !sort || sort === 'placedAt' || sort === '-placedAt';

/** Số đơn của nhóm: "3 đơn", hoặc "3 đơn ở trang này" khi ngày có thể còn đơn ở trang khác. */
export const dayCountText = (g: { items: unknown[]; partial: boolean }) => `${g.items.length} đơn${g.partial ? ' ở trang này' : ''}`;
