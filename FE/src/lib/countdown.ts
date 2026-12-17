/**
 * Đếm ngược của landing page (khối "countdown"). Thời điểm lưu dạng ISO 8601 có múi giờ; admin nhập theo giờ Việt Nam.
 */

/** Việt Nam dùng UTC+7 quanh năm (không đổi giờ mùa hè). */
const VN_OFFSET_MS = 7 * 3600_000;
const LOCAL_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export interface CountdownParts { ended: boolean; days: number; hours: number; minutes: number; seconds: number }

/** Thời gian còn lại tới `endsAt` tính từ `now` (ms). Ngày giờ không đọc được thì trả null. */
export function countdownParts(endsAt: string, now: number): CountdownParts | null {
  const end = Date.parse(endsAt);
  if (Number.isNaN(end)) return null;
  const left = Math.max(0, Math.floor((end - now) / 1000));
  return {
    ended: left === 0,
    days: Math.floor(left / 86400),
    hours: Math.floor((left % 86400) / 3600),
    minutes: Math.floor((left % 3600) / 60),
    seconds: left % 60,
  };
}

/** Câu đọc được cho trình đọc màn hình, vd "Còn 3 ngày 4 giờ 5 phút". */
export function describeCountdown(p: CountdownParts): string {
  if (p.ended) return 'Đã hết thời gian đếm ngược';
  const parts = [p.days && `${p.days} ngày`, (p.days || p.hours) && `${p.hours} giờ`, `${p.minutes} phút`].filter(Boolean);
  return `Còn ${parts.join(' ')}`;
}

/** Giá trị ô datetime-local (giờ Việt Nam, "2027-02-06T00:00") thành ISO có múi giờ; ô trống thì trả "". */
export function vnLocalToIso(local: string): string {
  return LOCAL_RE.test(local) ? `${local}:00+07:00` : '';
}

/** ISO có múi giờ thành giá trị ô datetime-local theo giờ Việt Nam; không đọc được thì trả "". */
export function isoToVnLocal(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  return new Date(t + VN_OFFSET_MS).toISOString().slice(0, 16);
}
