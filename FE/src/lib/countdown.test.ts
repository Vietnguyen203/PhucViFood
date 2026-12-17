import { describe, expect, it } from 'vitest';
import { countdownParts, describeCountdown, isoToVnLocal, vnLocalToIso } from './countdown';

const END = '2027-02-06T00:00:00+07:00';
const at = (iso: string) => Date.parse(iso);

describe('đếm ngược', () => {
  it('tách ngày, giờ, phút, giây còn lại', () => {
    expect(countdownParts(END, at('2027-02-04T21:58:30+07:00'))).toEqual({ ended: false, days: 1, hours: 2, minutes: 1, seconds: 30 });
  });

  it('quá giờ thì dừng ở 0 và báo đã hết', () => {
    expect(countdownParts(END, at('2027-02-06T00:00:01+07:00'))).toEqual({ ended: true, days: 0, hours: 0, minutes: 0, seconds: 0 });
  });

  it('ngày giờ không đọc được thì trả null', () => {
    expect(countdownParts('', 0)).toBeNull();
    expect(countdownParts('không phải ngày', 0)).toBeNull();
  });

  it('câu cho trình đọc màn hình bỏ phần bằng 0 ở đầu', () => {
    expect(describeCountdown({ ended: false, days: 3, hours: 0, minutes: 5, seconds: 1 })).toBe('Còn 3 ngày 0 giờ 5 phút');
    expect(describeCountdown({ ended: false, days: 0, hours: 0, minutes: 5, seconds: 1 })).toBe('Còn 5 phút');
    expect(describeCountdown({ ended: true, days: 0, hours: 0, minutes: 0, seconds: 0 })).toBe('Đã hết thời gian đếm ngược');
  });

  it('đổi qua lại giữa ô nhập giờ Việt Nam và ISO có múi giờ', () => {
    expect(vnLocalToIso('2027-02-06T00:00')).toBe(END);
    expect(vnLocalToIso('')).toBe('');
    expect(isoToVnLocal(END)).toBe('2027-02-06T00:00');
    expect(isoToVnLocal('2027-02-05T17:00:00Z')).toBe('2027-02-06T00:00');
    expect(isoToVnLocal('')).toBe('');
  });
});
