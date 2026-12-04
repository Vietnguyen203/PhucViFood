import { formatVnd } from '../money';

/** Một thông báo trong chuông (admin: việc cần xử lý; CTV: đơn mới, hoa hồng, chi trả). */
export interface AdminNotice {
  key: string;
  /** Quyết định màu chấm: order, affiliate, payout, confirmed, cancelled, paid, approved, rejected. */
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
  ].sort((a, b) => b.at.localeCompare(a.at));
  const groups: NoticeGroup[] = [
    { kind: 'order', label: 'Đơn chờ xác nhận', total: s.orders.total, href: '/admin/orders?status=PLACED' },
    { kind: 'affiliate', label: 'CTV chờ duyệt', total: s.affiliates.total, href: '/admin/affiliates?status=PENDING' },
    { kind: 'payout', label: 'Yêu cầu rút tiền chờ xử lý', total: s.payouts.total, href: '/admin/payout-requests' },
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

/** Số thông báo mới: việc phát sinh sau lần cuối admin mở chuông (chưa mở lần nào thì tất cả đều mới). */
export function countUnread(items: AdminNotice[], lastSeen: string | null): number {
  return lastSeen ? items.filter((i) => i.at > lastSeen).length : items.length;
}

/** Tiêu đề tab kèm số mới ở đầu, vd "(3) Đơn hàng | Phúc Vị Foods"; 0 thì bỏ số. */
export function titleWithCount(title: string, unread: number): string {
  const base = title.replace(/^\(\d+\+?\)\s*/, '');
  return unread > 0 ? `(${unread > 99 ? '99+' : unread}) ${base}` : base;
}
