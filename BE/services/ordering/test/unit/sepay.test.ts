import { describe, expect, it } from 'vitest';
import { decide, extractOrderCode, isValidApiKey, parseSepayPayload, parseVnTime } from '../../src/payments/sepay';

const sample = {
  id: 92704, gateway: 'Vietcombank', transactionDate: '2026-12-03 14:02:37', accountNumber: '0123499999', code: null,
  content: 'MBVCB.3278907687 PV261203G7FR CHUYEN TIEN', transferType: 'in', transferAmount: 500000, accumulated: 19077000,
  subAccount: null, referenceCode: 'MBVCB.3278907687', description: '',
};

describe('SePay: đọc webhook', () => {
  it('đọc đúng dữ liệu mẫu, bỏ trường thừa', () => {
    expect(parseSepayPayload(sample)).toMatchObject({ id: 92704, transferType: 'in', transferAmount: 500000, referenceCode: 'MBVCB.3278907687', accountNumber: '0123499999' });
  });

  it('từ chối dữ liệu sai', () => {
    for (const bad of [null, 'x', { ...sample, id: 'abc' }, { ...sample, id: -1 }, { ...sample, transferAmount: 1.5 }, { ...sample, transferType: 'both' }]) {
      expect(parseSepayPayload(bad)).toBeNull();
    }
  });

  it('giờ Việt Nam -> UTC', () => {
    expect(parseVnTime('2026-12-03 14:02:37').toISOString()).toBe('2026-12-03T07:02:37.000Z');
    const fb = new Date('2026-01-01T00:00:00Z');
    expect(parseVnTime('03/12/2026', fb)).toBe(fb);
  });
});

describe('SePay: tìm mã đơn trong nội dung', () => {
  it.each([
    ['PV-261203-G7FR', 'PV-261203-G7FR'],
    ['MBVCB.3278907687 PV261203G7FR CHUYEN TIEN', 'PV-261203-G7FR'],
    ['thanh toan pv 261203 g7fr', 'PV-261203-G7FR'],
    ['IBFT PV-261203-G7FR-NGUYEN VAN A', 'PV-261203-G7FR'],
  ])('%s', (content, code) => expect(extractOrderCode(content)).toBe(code));

  it('không có mã hoặc ký tự không thuộc bảng chữ mã đơn (I, L, O, 0, 1)', () => {
    expect(extractOrderCode('chuyen tien an trua')).toBeNull();
    expect(extractOrderCode('PV261203OIL0')).toBeNull();
    expect(extractOrderCode('PV2612G7FR')).toBeNull();
  });
});

describe('SePay: khóa API', () => {
  const key = 'khoa-bi-mat-1234567890';
  it('đúng định dạng "Apikey <khóa>"', () => {
    expect(isValidApiKey(`Apikey ${key}`, key)).toBe(true);
    expect(isValidApiKey(`apikey  ${key} `, key)).toBe(true);
  });
  it('sai khóa, thiếu hoặc sai kiểu', () => {
    for (const h of [undefined, '', key, `Bearer ${key}`, 'Apikey sai', `Apikey ${key}x`]) expect(isValidApiKey(h, key)).toBe(false);
    expect(isValidApiKey(`Apikey ${key}`, '')).toBe(false);
  });
});

describe('SePay: đối chiếu với đơn', () => {
  const order = { paymentMethod: 'BANK_QR', paymentStatus: 'UNPAID', status: 'PLACED', totalAmount: 500000n };
  it('đủ tiền: ghi nhận; dư tiền: vẫn ghi nhận, kèm ghi chú', () => {
    expect(decide(order, 500000)).toEqual({ result: 'MATCHED', note: '' });
    expect(decide(order, 510000)).toMatchObject({ result: 'MATCHED', note: expect.stringContaining('dư 10000') });
  });
  it('thiếu tiền: để admin xử lý', () => {
    expect(decide(order, 499000).result).toBe('AMOUNT_MISMATCH');
  });
  it('đơn không chờ chuyển khoản: đã trả, đã hủy, COD/VNPay', () => {
    expect(decide({ ...order, paymentStatus: 'PAID' }, 500000).result).toBe('NOT_PAYABLE');
    expect(decide({ ...order, status: 'CANCELLED' }, 500000)).toMatchObject({ result: 'NOT_PAYABLE', note: expect.stringContaining('hoàn tiền') });
    expect(decide({ ...order, paymentMethod: 'COD', paymentStatus: 'PENDING' }, 500000).result).toBe('NOT_PAYABLE');
  });
});
