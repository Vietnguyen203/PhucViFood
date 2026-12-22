import { emailButton, emailLayout, escapeHtml, formatVnd, type MailMessage } from '@phucvi/shared-library/mail';
import type { OrderStatus } from '@phucvi/shared-library/contracts';

/** Việc cần báo khách qua thư: đơn đổi sang một trạng thái, hoặc cửa hàng đã nhận tiền. */
export type OrderMailEvent = { kind: 'status'; status: OrderStatus; reason?: string | null } | { kind: 'paid' };

export interface StatusMailOrder { code: string; totalAmount: number | bigint; shipName: string }

interface Content { subject: string; title: string; lines: string[] }

/** Nội dung từng loại thư; null = không gửi (vd đơn hoàn tất do khách tự bấm xác nhận). */
function contentFor(o: StatusMailOrder, e: OrderMailEvent): Content | null {
  if (e.kind === 'paid') {
    return { subject: `Phúc Vị Foods: đã nhận thanh toán đơn ${o.code}`, title: 'Đã nhận thanh toán', lines: [`Phúc Vị đã nhận ${formatVnd(o.totalAmount)} cho đơn ${o.code}. Đơn sẽ sớm được chuẩn bị và giao tới bạn.`] };
  }
  switch (e.status) {
    case 'CONFIRMED':
      return { subject: `Phúc Vị Foods: đơn ${o.code} đã được xác nhận`, title: 'Đơn hàng đã được xác nhận', lines: [`Phúc Vị đã xác nhận đơn ${o.code} và đang chuẩn bị hàng cho bạn.`] };
    case 'SHIPPING':
      return { subject: `Phúc Vị Foods: đơn ${o.code} đang được giao`, title: 'Đơn hàng đang được giao', lines: [`Đơn ${o.code} đã được giao cho đơn vị vận chuyển. Bạn để ý điện thoại để nhận hàng nhé.`] };
    case 'DELIVERED':
      return { subject: `Phúc Vị Foods: đơn ${o.code} đã giao tới bạn`, title: 'Đơn hàng đã giao', lines: [`Đơn ${o.code} đã được giao. Khi nhận đủ hàng, bạn bấm "Đã nhận hàng" ở trang theo dõi đơn giúp Phúc Vị nhé.`] };
    case 'CANCELLED':
      return { subject: `Phúc Vị Foods: đơn ${o.code} đã bị hủy`, title: 'Đơn hàng đã bị hủy', lines: [`Đơn ${o.code} đã bị hủy.`, ...(e.reason ? [`Lý do: ${e.reason}`] : []), 'Nếu bạn đã thanh toán, Phúc Vị sẽ liên hệ để hoàn tiền.'] };
    case 'RETURNED':
      return { subject: `Phúc Vị Foods: đơn ${o.code} đã được hoàn trả`, title: 'Đơn hàng đã hoàn trả', lines: [`Đơn ${o.code} đã được ghi nhận hoàn trả.`, ...(e.reason ? [`Lý do: ${e.reason}`] : [])] };
    default:
      return null;
  }
}

/** Thư báo khách khi đơn đổi trạng thái hoặc đã nhận thanh toán. Dữ liệu khách nhập đều được thoát HTML. */
export function buildOrderStatusMail(o: StatusMailOrder, e: OrderMailEvent, to: string, publicBaseUrl: string): MailMessage | null {
  const c = contentFor(o, e);
  if (!c) return null;
  const trackUrl = `${publicBaseUrl}/orders/${encodeURIComponent(o.code)}`;
  const greeting = `Chào ${o.shipName},`;
  const bodyHtml = `<p style="margin:0 0 12px">${escapeHtml(greeting)}</p>
${c.lines.map((l) => `<p style="margin:0 0 10px">${escapeHtml(l)}</p>`).join('\n')}
${emailButton(trackUrl, 'Xem đơn hàng')}
<p style="margin:0;font-size:12px;color:#826d69">Đăng nhập tài khoản Phúc Vị của bạn để xem đơn và lịch sử đặt hàng.</p>`;
  const text = [greeting, '', ...c.lines, '', `Xem đơn: ${trackUrl}`].join('\n');
  return { to, subject: c.subject, text, html: emailLayout({ title: c.title, bodyHtml }) };
}
