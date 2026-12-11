import { emailButton, emailLayout, escapeHtml, formatVnd, type MailMessage } from '@phucvi/shared-library/mail';
import type { AdjustmentCreatedPayload, PayoutPaidPayload } from '@phucvi/shared-library/contracts';

/** Ngày giờ theo giờ Việt Nam, vd "11/12/2026 14:30". */
function vnDateTime(iso: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh', hourCycle: 'h23', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).formatToParts(new Date(iso));
  const get = (t: Intl.DateTimeFormatPartTypes) => parts.find((x) => x.type === t)?.value ?? '';
  return `${get('day')}/${get('month')}/${get('year')} ${get('hour')}:${get('minute')}`;
}

/** Lý do viết thường chữ đầu để đặt sau dấu hai chấm. */
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** Lần chi không có tiền nào (kỳ team 0₫, không có khoản trừ) thì không gửi thư. */
export const shouldMailPayout = (p: PayoutPaidPayload): boolean => p.amount > 0 || p.adjustmentAmount > 0;

/** Thư báo đã chuyển hoa hồng (đợt chi của CTV hoặc kỳ của Team Kinh Doanh). */
export function buildPayoutPaidMail(to: string, p: PayoutPaidPayload, publicBaseUrl: string): MailMessage {
  const team = p.kind === 'TEAM_PERIOD';
  const link = `${publicBaseUrl}${team ? '/affiliate/account/team-commission' : '/affiliate/account/payouts'}`;
  const what = team && p.periodLabel ? `hoa hồng kỳ ${p.periodLabel}` : 'hoa hồng';
  const lines: Array<[string, string]> = [['Số tiền đã chuyển', formatVnd(p.amount)]];
  if (p.adjustmentAmount > 0) lines.push(['Đã trừ (đơn hủy / hoàn sau khi đã chi)', formatVnd(p.adjustmentAmount)]);
  if (p.paymentReference) lines.push(['Mã giao dịch', p.paymentReference]);
  lines.push(['Thời gian', vnDateTime(p.paidAt)]);
  const rows = lines.map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#826d69">${escapeHtml(k)}</td><td style="padding:4px 0"><b>${escapeHtml(v)}</b></td></tr>`).join('');
  const bodyHtml = `<p style="margin:0 0 12px">Phúc Vị đã chuyển ${escapeHtml(what)} cho bạn vào tài khoản ngân hàng đã đăng ký.</p>
<table style="border-collapse:collapse;margin:0 0 16px">${rows}</table>
${emailButton(link, 'Xem chi tiết')}
<p style="margin:0;font-size:12px;color:#826d69">Nếu chưa thấy tiền về sau 1 ngày làm việc, vui lòng liên hệ Phúc Vị.</p>`;
  const text = `Phúc Vị đã chuyển ${what} cho bạn vào tài khoản ngân hàng đã đăng ký.\n\n${lines.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nXem chi tiết: ${link}`;
  return { to, subject: `Phúc Vị Foods: đã chuyển ${formatVnd(p.amount)} ${what}`, text, html: emailLayout({ title: 'Đã chuyển hoa hồng', bodyHtml }) };
}

/** Thư báo phát sinh khoản trừ: đơn bị hủy / hoàn sau khi hoa hồng của đơn đã được chi. */
export function buildAdjustmentMail(to: string, p: AdjustmentCreatedPayload, publicBaseUrl: string): MailMessage {
  const link = `${publicBaseUrl}/affiliate/account/payouts`;
  const bodyHtml = `<p style="margin:0 0 12px">Đơn <b>${escapeHtml(p.orderCode)}</b>: ${escapeHtml(lowerFirst(p.reason))}.</p>
<p style="margin:0 0 12px">Hoa hồng <b>${escapeHtml(formatVnd(p.amount))}</b> của đơn này đã được chi trước đó, nên sẽ được trừ vào lần chi trả tiếp theo của bạn. Bạn không cần chuyển lại tiền.</p>
${emailButton(link, 'Xem chi trả và khoản trừ')}`;
  const text = `Đơn ${p.orderCode}: ${lowerFirst(p.reason)}.\n\nHoa hồng ${formatVnd(p.amount)} của đơn này đã được chi trước đó, nên sẽ được trừ vào lần chi trả tiếp theo của bạn. Bạn không cần chuyển lại tiền.\n\nXem chi tiết: ${link}`;
  return { to, subject: `Phúc Vị Foods: khoản trừ hoa hồng đơn ${p.orderCode}`, text, html: emailLayout({ title: 'Phát sinh khoản trừ hoa hồng', bodyHtml }) };
}
