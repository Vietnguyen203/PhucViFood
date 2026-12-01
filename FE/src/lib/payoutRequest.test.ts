import { describe, expect, it } from 'vitest';
import { bankLine, payoutRequestTone, progressPercent, shortfall } from './payoutRequest';

describe('tiến độ tới mức rút tối thiểu', () => {
  it('còn thiếu bao nhiêu', () => {
    expect(shortfall(60_000, 100_000)).toBe(40_000);
    expect(shortfall(100_000, 100_000)).toBe(0);
    expect(shortfall(150_000, 100_000)).toBe(0);
  });
  it('phần trăm giới hạn 0-100', () => {
    expect(progressPercent(0, 100_000)).toBe(0);
    expect(progressPercent(25_000, 100_000)).toBe(25);
    expect(progressPercent(99_999, 100_000)).toBe(99);
    expect(progressPercent(500_000, 100_000)).toBe(100);
    expect(progressPercent(-5, 100_000)).toBe(0);
  });
  it('mức tối thiểu bằng 0 thì coi như đạt', () => {
    expect(progressPercent(0, 0)).toBe(100);
  });
});

describe('hiển thị yêu cầu', () => {
  it('màu theo trạng thái', () => {
    expect(payoutRequestTone('APPROVED')).toBe('green');
    expect(payoutRequestTone('REJECTED')).toBe('red');
    expect(payoutRequestTone('PENDING')).toBe('amber');
    expect(payoutRequestTone('CANCELLED')).toBe('gray');
  });
  it('thông tin nhận tiền một dòng', () => {
    expect(bankLine({ name: 'Vietcombank', accountNo: '0011223344', accountHolder: 'NGUYEN VAN A' })).toBe('Vietcombank · 0011223344 · NGUYEN VAN A');
  });
});
