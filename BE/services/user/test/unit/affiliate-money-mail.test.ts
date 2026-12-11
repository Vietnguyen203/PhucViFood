import { describe, expect, it } from 'vitest';
import type { PayoutPaidPayload } from '@phucvi/shared-library/contracts';
import { buildAdjustmentMail, buildPayoutPaidMail, shouldMailPayout } from '../../src/users/affiliate-money-mail';

const payout: PayoutPaidPayload = {
  kind: 'PAYOUT', referenceId: 'p1', affiliateId: 'a1', userId: 'u1', amount: 1_180_000, adjustmentAmount: 0,
  periodLabel: null, paymentReference: null, paidAt: '2026-12-11T07:30:00.000Z',
};

describe('thư báo đã chi trả', () => {
  it('đợt chi của CTV: số tiền, giờ Việt Nam, link trang chi trả', () => {
    const m = buildPayoutPaidMail('ctv@example.com', payout, 'https://shop.test');
    expect(m.to).toBe('ctv@example.com');
    expect(m.subject).toContain('1.180.000₫');
    expect(m.text).toContain('11/12/2026 14:30');
    expect(m.text).toContain('https://shop.test/affiliate/account/payouts');
    expect(m.text).not.toContain('Đã trừ');
  });

  it('có khoản trừ và mã giao dịch thì ghi rõ; nội dung HTML được thoát ký tự', () => {
    const m = buildPayoutPaidMail('ctv@example.com', { ...payout, adjustmentAmount: 50_000, paymentReference: 'FT<123>' }, 'https://shop.test');
    expect(m.text).toContain('Đã trừ (đơn hủy / hoàn sau khi đã chi): 50.000₫');
    expect(m.html).toContain('FT&lt;123&gt;');
  });

  it('kỳ team: nêu tên kỳ, link trang hoa hồng theo kỳ', () => {
    const m = buildPayoutPaidMail('team@example.com', { ...payout, kind: 'TEAM_PERIOD', periodLabel: 'Tháng 11/2026' }, 'https://shop.test');
    expect(m.subject).toContain('hoa hồng kỳ Tháng 11/2026');
    expect(m.text).toContain('/affiliate/account/team-commission');
  });

  it('không có tiền nào (0₫, không khoản trừ) thì không gửi', () => {
    expect(shouldMailPayout({ ...payout, amount: 0 })).toBe(false);
    expect(shouldMailPayout({ ...payout, amount: 0, adjustmentAmount: 30_000 })).toBe(true);
  });
});

describe('thư báo khoản trừ', () => {
  it('nêu mã đơn, lý do, số tiền và việc trừ vào lần chi sau', () => {
    const m = buildAdjustmentMail('ctv@example.com', {
      adjustmentId: 'j1', affiliateId: 'a1', userId: 'u1', orderCode: 'PV-261118-G6H1', amount: 21_000, reason: 'Đơn bị hoàn sau khi đã chi trả hoa hồng',
    }, 'https://shop.test');
    expect(m.subject).toContain('PV-261118-G6H1');
    expect(m.text).toContain('đơn bị hoàn sau khi đã chi trả hoa hồng');
    expect(m.text).toContain('21.000₫');
    expect(m.text).toContain('lần chi trả tiếp theo');
  });
});
