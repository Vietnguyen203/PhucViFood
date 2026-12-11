import { emailButton, emailLayout, escapeHtml, type MailMessage } from '@phucvi/shared-library/mail';
import type { AffiliateStatus, UserRole } from '@phucvi/shared-library/contracts';

/**
 * Việc cần làm với tài khoản khi hồ sơ CTV đổi trạng thái (thuần hàm để dễ kiểm thử):
 * - Được duyệt lần đầu (PENDING -> ACTIVE): tài khoản khách thành tài khoản CTV, đăng xuất các phiên cũ (token còn ghi vai trò khách), gửi thư báo.
 * - Bị từ chối (PENDING -> REJECTED): giữ tài khoản khách, gửi thư báo.
 * - Tài khoản đã được admin đổi sang TEAM (Team Kinh Doanh) thì giữ nguyên TEAM khi được duyệt, vẫn gửi thư báo.
 * - Còn lại (tạm khóa, mở lại...): không đổi gì. Không bao giờ hạ hay đổi vai trò ADMIN.
 */
export interface AffiliateStatusAction { promote: boolean; mail: 'APPROVED' | 'REJECTED' | null }

export function actionFor(from: AffiliateStatus | null, to: AffiliateStatus, role: UserRole): AffiliateStatusAction {
  if (role === 'ADMIN') return { promote: false, mail: null };
  if (from === 'PENDING' && to === 'ACTIVE') return { promote: role === 'CUSTOMER', mail: 'APPROVED' };
  if (from === 'PENDING' && to === 'REJECTED') return { promote: false, mail: 'REJECTED' };
  return { promote: false, mail: null };
}

export function buildApprovedMail(to: string, publicBaseUrl: string): MailMessage {
  const link = `${publicBaseUrl}/login`;
  const bodyHtml = `<p style="margin:0 0 12px">Chúc mừng! Hồ sơ cộng tác viên của tài khoản <b>${escapeHtml(to)}</b> đã được Phúc Vị duyệt.</p>
<p style="margin:0 0 12px">Tài khoản của bạn đã chuyển thành tài khoản cộng tác viên. Vui lòng <b>đăng nhập lại</b> để vào khu cộng tác viên, tạo link giới thiệu và theo dõi hoa hồng.</p>
${emailButton(link, 'Đăng nhập khu cộng tác viên')}
<p style="margin:0;font-size:12px;color:#826d69">Bạn vẫn mua hàng bình thường bằng tài khoản này.</p>`;
  const text = `Chúc mừng! Hồ sơ cộng tác viên của tài khoản ${to} đã được Phúc Vị duyệt.\n\nTài khoản của bạn đã chuyển thành tài khoản cộng tác viên. Đăng nhập lại để vào khu cộng tác viên: ${link}`;
  return { to, subject: 'Phúc Vị Foods: hồ sơ cộng tác viên đã được duyệt', text, html: emailLayout({ title: 'Hồ sơ đã được duyệt', bodyHtml }) };
}

export function buildRejectedMail(to: string, publicBaseUrl: string): MailMessage {
  const link = `${publicBaseUrl}/info/contact`;
  const bodyHtml = `<p style="margin:0 0 12px">Rất tiếc, hồ sơ cộng tác viên của tài khoản <b>${escapeHtml(to)}</b> chưa được duyệt lần này.</p>
<p style="margin:0 0 12px">Tài khoản của bạn vẫn dùng để mua hàng như bình thường. Nếu cần biết thêm lý do, vui lòng liên hệ Phúc Vị.</p>
${emailButton(link, 'Liên hệ Phúc Vị')}`;
  const text = `Rất tiếc, hồ sơ cộng tác viên của tài khoản ${to} chưa được duyệt lần này. Tài khoản vẫn dùng để mua hàng bình thường. Liên hệ: ${link}`;
  return { to, subject: 'Phúc Vị Foods: kết quả duyệt hồ sơ cộng tác viên', text, html: emailLayout({ title: 'Kết quả duyệt hồ sơ', bodyHtml }) };
}
