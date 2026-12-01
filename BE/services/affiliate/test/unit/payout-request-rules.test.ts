import { describe, expect, it } from 'vitest';
import { availableBalance, checkRequest, hasPaymentInfo, type RequestInput } from '../../src/commissions/payout-request-rules';

const base: RequestInput = { status: 'ACTIVE', hasOpenRequest: false, hasPaymentInfo: true, available: 150_000n, min: 100_000n };

describe('số dư rút được', () => {
  it('hoa hồng đã xác nhận trừ khoản trừ chờ, không âm', () => {
    expect(availableBalance(130_000n, 30_000n)).toBe(100_000n);
    expect(availableBalance(20_000n, 50_000n)).toBe(0n);
    expect(availableBalance(0n, 0n)).toBe(0n);
  });
});

describe('được gửi yêu cầu rút không', () => {
  it('đủ điều kiện', () => {
    expect(checkRequest(base)).toEqual({ ok: true });
  });
  it('đúng bằng mức tối thiểu thì được, thiếu 1đ thì không', () => {
    expect(checkRequest({ ...base, available: 100_000n }).ok).toBe(true);
    const r = checkRequest({ ...base, available: 99_999n });
    expect(r).toMatchObject({ ok: false, reason: 'BELOW_MINIMUM' });
  });
  it('số dư 0 luôn bị chặn kể cả khi mức tối thiểu là 0', () => {
    expect(checkRequest({ ...base, available: 0n, min: 0n })).toMatchObject({ ok: false, reason: 'BELOW_MINIMUM' });
    expect(checkRequest({ ...base, available: 1n, min: 0n }).ok).toBe(true);
  });
  it.each([
    ['chưa duyệt', { status: 'PENDING' as const }, 'NOT_ACTIVE'],
    ['bị khóa', { status: 'SUSPENDED' as const }, 'NOT_ACTIVE'],
    ['bị từ chối', { status: 'REJECTED' as const }, 'NOT_ACTIVE'],
    ['đã có yêu cầu chờ', { hasOpenRequest: true }, 'OPEN_REQUEST'],
    ['thiếu thông tin nhận tiền', { hasPaymentInfo: false }, 'NO_PAYMENT_INFO'],
  ])('chặn: %s', (_n, over, reason) => {
    expect(checkRequest({ ...base, ...over })).toMatchObject({ ok: false, reason });
  });
  it('nhiều lý do cùng lúc: báo theo thứ tự ưu tiên', () => {
    expect(checkRequest({ ...base, status: 'SUSPENDED', hasOpenRequest: true, hasPaymentInfo: false, available: 0n })).toMatchObject({ reason: 'NOT_ACTIVE' });
    expect(checkRequest({ ...base, hasOpenRequest: true, hasPaymentInfo: false, available: 0n })).toMatchObject({ reason: 'OPEN_REQUEST' });
    expect(checkRequest({ ...base, hasPaymentInfo: false, available: 0n })).toMatchObject({ reason: 'NO_PAYMENT_INFO' });
  });
  it('thông báo ghi rõ số dư và mức tối thiểu', () => {
    const r = checkRequest({ ...base, available: 60_000n });
    expect(r.ok === false && r.message).toContain('60.000');
    expect(r.ok === false && r.message).toContain('100.000');
  });
});

describe('thông tin nhận tiền', () => {
  it('cần đủ ngân hàng, số tài khoản và chủ tài khoản không rỗng', () => {
    expect(hasPaymentInfo({ bankName: 'VCB', bankAccountNo: '001', bankAccountHolder: 'A' })).toBe(true);
    expect(hasPaymentInfo({ bankName: 'VCB', bankAccountNo: '  ', bankAccountHolder: 'A' })).toBe(false);
    expect(hasPaymentInfo({ bankName: null, bankAccountNo: '001', bankAccountHolder: 'A' })).toBe(false);
  });
});
