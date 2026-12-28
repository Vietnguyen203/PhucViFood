import { formatPhone } from '../consultation';
import { formatVnd } from '../money';

/** Một thông báo trong chuông (admin: việc cần xử lý; CTV: đơn mới, hoa hồng, chi trả). */
export interface AdminNotice {
  key: string;
  /** Quyết định màu chấm: order, affiliate, payout, consultation, care, confirmed, cancelled, paid, approved, rejected. */
  kind: string;
  title: string;
  detail: string;
  at: string;
  href: string;
}

export interface NoticeGroup {
  kind: string;
  label: string;
  /** Tổng số việc đang chờ (không chỉ những mục hiện trong danh sách). */
  total: number;
  href: string;
}

export interface NoticeSources {
  orders: { total: number; items: Array<{ id: string; code: string; totalAmount: number; placedAt: string; shipping: { name: string } }> };
  affiliates: { total: number; items: Array<{ id: string; fullName: string; phone: string; createdAt: string }> };
  payouts: { total: number; items: Array<{ id: string; amount: number; createdAt: string; affiliate?: { fullName: string } | null }> };
  /** Yêu cầu tư vấn chờ gọi (trạng thái NEW). */
  consultations: { total: number; items: Array<{ id: string; phone: string; note: string | null; createdAt: string }> };
  /** Đơn đã giao, CSKH chưa liên hệ (hàng chờ CSKH, contacted=no). */
  care: { total: number; items: Array<{ id: string; code: string; shipName: string; daysWaiting: number; deliveredAt: string | null }> };
}

/** Dữ liệu chuông: admin có nhóm việc đang chờ (số trên chuông = tổng việc chờ); CTV không có nhóm (số = số mới). */
export interface NoticeData { items: AdminNotice[]; groups?: NoticeGroup[]; total?: number }

/** Gộp các nguồn thành danh sách mới nhất trước, kèm tổng từng nhóm. */
export function buildNotices(s: NoticeSources): Required<NoticeData> {
  const items: AdminNotice[] = [
    ...s.orders.items.map((o) => ({
      key: `order:${o.id}`, kind: 'order' as const, title: `Đơn mới ${o.code}`, detail: `${o.shipping.name} · ${formatVnd(o.totalAmount)}`, at: o.placedAt, href: `/admin/orders/${o.id}`,
    })),
    ...s.affiliates.items.map((a) => ({
      key: `affiliate:${a.id}`, kind: 'affiliate' as const, title: `Đăng ký CTV: ${a.fullName}`, detail: a.phone, at: a.createdAt, href: '/admin/affiliates?status=PENDING',
    })),
    ...s.payouts.items.map((p) => ({
      key: `payout:${p.id}`, kind: 'payout' as const, title: `Yêu cầu rút tiền${p.affiliate ? `: ${p.affiliate.fullName}` : ''}`, detail: formatVnd(p.amount), at: p.createdAt, href: '/admin/payout-requests',
    })),
    ...s.consultations.items.map((c) => ({
      key: `consultation:${c.id}`, kind: 'consultation' as const, title: `Khách cần tư vấn: ${formatPhone(c.phone)}`, detail: c.note?.trim() || 'Chờ gọi lại', at: c.createdAt, href: '/admin/consultations',
    })),
    ...s.care.items.map((o) => ({
      key: `care:${o.id}`, kind: 'care' as const, title: `Chờ CSKH liên hệ: đơn ${o.code}`, detail: `${o.shipName} · đã giao ${o.daysWaiting} ngày`, at: o.deliveredAt ?? '', href: `/admin/orders/${o.id}`,
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const groups: NoticeGroup[] = [
    { kind: 'order', label: 'Đơn chờ xác nhận', total: s.orders.total, href: '/admin/orders?status=PLACED' },
    { kind: 'affiliate', label: 'CTV chờ duyệt', total: s.affiliates.total, href: '/admin/affiliates?status=PENDING' },
    { kind: 'payout', label: 'Yêu cầu rút tiền chờ xử lý', total: s.payouts.total, href: '/admin/payout-requests' },
    { kind: 'consultation', label: 'Tư vấn chờ gọi', total: s.consultations.total, href: '/admin/consultations' },
    { kind: 'care', label: 'Đơn chờ CSKH liên hệ', total: s.care.total, href: '/admin/care-queue' },
  ];
  return { items, groups, total: groups.reduce((n, g) => n + g.total, 0) };
}

export interface PartnerNoticeSources {
  commissions: Array<{ id: string; orderCode: string; amount: number; createdAt: string; confirmedAt: string | null; cancelledAt: string | null; cancelReason: string | null }>;
  payouts: Array<{ id: string; totalAmount: number; createdAt: string }>;
  requests: Array<{ id: string; amount: number; status: string; handledAt: string | null; rejectReason: string | null }>;
}

/** Thông báo của CTV, mới nhất trước: đơn mới qua link, hoa hồng được xác nhận / bị hủy, đã chi trả, yêu cầu rút tiền được duyệt / từ chối. */
export function buildPartnerNotices(s: PartnerNoticeSources, limit = 15): NoticeData {
  const items: AdminNotice[] = [];
  for (const c of s.commissions) {
    // Đơn mới không kèm số tiền: hoa hồng dự kiến đang ẩn với CTV.
    items.push({ key: `order:${c.id}`, kind: 'order', title: `Đơn mới ${c.orderCode} qua link của bạn`, detail: 'Chờ giao hàng thành công', at: c.createdAt, href: '/affiliate/account/orders' });
    if (c.confirmedAt) items.push({ key: `confirmed:${c.id}`, kind: 'confirmed', title: `Hoa hồng đơn ${c.orderCode} đã được xác nhận`, detail: formatVnd(c.amount), at: c.confirmedAt, href: '/affiliate/account/commissions' });
    if (c.cancelledAt) items.push({ key: `cancelled:${c.id}`, kind: 'cancelled', title: `Hoa hồng đơn ${c.orderCode} bị hủy`, detail: c.cancelReason || 'Đơn bị hủy hoặc hoàn', at: c.cancelledAt, href: '/affiliate/account/commissions' });
  }
  for (const p of s.payouts) {
    items.push({ key: `paid:${p.id}`, kind: 'paid', title: `Phúc Vị đã chi trả ${formatVnd(p.totalAmount)}`, detail: 'Kiểm tra tài khoản ngân hàng của bạn', at: p.createdAt, href: '/affiliate/account/payouts' });
  }
  for (const r of s.requests) {
    if (!r.handledAt) continue;
    if (r.status === 'APPROVED') items.push({ key: `approved:${r.id}`, kind: 'approved', title: 'Yêu cầu rút tiền đã được duyệt', detail: formatVnd(r.amount), at: r.handledAt, href: '/affiliate/account/payouts' });
    else if (r.status === 'REJECTED') items.push({ key: `rejected:${r.id}`, kind: 'rejected', title: 'Yêu cầu rút tiền bị từ chối', detail: r.rejectReason || formatVnd(r.amount), at: r.handledAt, href: '/affiliate/account/payouts' });
  }
  return { items: items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit) };
}

export interface TeamNoticeOrder {
  id: string; code: string; customer: string; totalAmount: number;
  history?: Array<{ fromStatus: string | null; toStatus: string; actorType: string; at: string }>;
}

/** Trạng thái đơn báo cho team (đơn mới cần xác nhận, đơn được Phúc Vị / khách / hệ thống đổi trạng thái). */
const TEAM_STATUS_TITLE: Record<string, string> = {
  CONFIRMED: 'đã xác nhận', SHIPPING: 'đang giao', DELIVERED: 'đã giao', COMPLETED: 'đã hoàn tất', CANCELLED: 'đã hủy', RETURNED: 'đã hoàn trả',
};
const TEAM_ACTOR: Record<string, string> = { SYSTEM: 'Hệ thống', CUSTOMER: 'Khách', ADMIN: 'Phúc Vị' };

/**
 * Thông báo của team kinh doanh, mới nhất trước: đơn mới qua link của team (chờ xác nhận) và đơn đổi trạng thái.
 * Thao tác do chính team làm thì không báo lại.
 */
export function buildTeamNotices(orders: TeamNoticeOrder[], limit = 15): NoticeData {
  const items: AdminNotice[] = [];
  for (const o of orders) {
    const href = `/affiliate/account/orders?open=${encodeURIComponent(o.id)}`;
    for (const h of o.history ?? []) {
      if (h.fromStatus === h.toStatus || h.actorType === 'TEAM') continue;
      if (h.toStatus === 'PLACED') {
        items.push({ key: `placed:${o.id}`, kind: 'order', title: `Đơn mới ${o.code} cần xác nhận`, detail: `${o.customer} · ${formatVnd(o.totalAmount)}`, at: h.at, href });
        continue;
      }
      const label = TEAM_STATUS_TITLE[h.toStatus];
      if (!label) continue;
      const kind = h.toStatus === 'CANCELLED' || h.toStatus === 'RETURNED' ? 'cancelled' : 'confirmed';
      items.push({ key: `${h.toStatus}:${o.id}`, kind, title: `Đơn ${o.code} ${label}`, detail: `${TEAM_ACTOR[h.actorType] ?? ''}${TEAM_ACTOR[h.actorType] ? ' · ' : ''}${o.customer}`, at: h.at, href });
    }
  }
  return { items: items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit) };
}

export interface CustomerNoticeOrder {
  code: string;
  totalAmount: number;
  history?: Array<{ status: string; at: string }>;
  /** Lúc cửa hàng ghi nhận đã nhận tiền (null: chưa). */
  paidAt?: string | null;
}

/** Trạng thái đơn cần báo khách (đặt hàng và hoàn tất do chính khách làm nên không báo). */
const CUSTOMER_STATUS_NOTICE: Record<string, { kind: string; title: (code: string) => string; detail: string }> = {
  CONFIRMED: { kind: 'confirmed', title: (c) => `Đơn ${c} đã được xác nhận`, detail: 'Phúc Vị đang chuẩn bị hàng' },
  SHIPPING: { kind: 'shipping', title: (c) => `Đơn ${c} đang được giao`, detail: 'Để ý điện thoại để nhận hàng nhé' },
  DELIVERED: { kind: 'delivered', title: (c) => `Đơn ${c} đã giao tới bạn`, detail: 'Nhận đủ hàng thì bấm "Đã nhận hàng"' },
  CANCELLED: { kind: 'cancelled', title: (c) => `Đơn ${c} đã bị hủy`, detail: 'Xem chi tiết trong đơn hàng' },
  RETURNED: { kind: 'cancelled', title: (c) => `Đơn ${c} đã hoàn trả`, detail: 'Xem chi tiết trong đơn hàng' },
};

/** Thông báo của khách, mới nhất trước: đơn đổi trạng thái và lúc Phúc Vị đã nhận tiền. */
export function buildCustomerNotices(orders: CustomerNoticeOrder[], limit = 15): NoticeData {
  const items: AdminNotice[] = [];
  for (const o of orders) {
    const href = `/account?order=${encodeURIComponent(o.code)}`;
    for (const h of o.history ?? []) {
      const n = CUSTOMER_STATUS_NOTICE[h.status];
      if (n) items.push({ key: `${h.status}:${o.code}`, kind: n.kind, title: n.title(o.code), detail: n.detail, at: h.at, href });
    }
    if (o.paidAt) items.push({ key: `paid:${o.code}`, kind: 'paid', title: `Đã nhận thanh toán đơn ${o.code}`, detail: formatVnd(o.totalAmount), at: o.paidAt, href });
  }
  return { items: items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit) };
}

/** Số thông báo mới: việc phát sinh sau lần cuối admin mở chuông (chưa mở lần nào thì tất cả đều mới). */
export function countUnread(items: AdminNotice[], lastSeen: string | null): number {
  return lastSeen ? items.filter((i) => i.at > lastSeen).length : items.length;
}

/** Tiêu đề tab kèm số mới ở đầu, vd "(3) Đơn hàng | Phúc Vị Foods"; 0 thì bỏ số. */
export function titleWithCount(title: string, unread: number): string {
  const base = title.replace(/^\(\d+\+?\)\s*/, '');
  return unread > 0 ? `(${unread > 99 ? '99+' : unread}) ${base}` : base;
}
