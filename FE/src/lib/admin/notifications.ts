import { formatVnd } from '../money';

/** Một việc cần admin để ý (đơn mới, CTV chờ duyệt, yêu cầu rút tiền). */
export interface AdminNotice {
  key: string;
  kind: 'order' | 'affiliate' | 'payout';
  title: string;
  detail: string;
  at: string;
  href: string;
}

export interface NoticeGroup {
  kind: AdminNotice['kind'];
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

/** Gộp các nguồn thành danh sách mới nhất trước, kèm tổng từng nhóm. */
export function buildNotices(s: NoticeSources): { items: AdminNotice[]; groups: NoticeGroup[]; total: number } {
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

/** Số thông báo mới: việc phát sinh sau lần cuối admin mở chuông (chưa mở lần nào thì tất cả đều mới). */
export function countUnread(items: AdminNotice[], lastSeen: string | null): number {
  return lastSeen ? items.filter((i) => i.at > lastSeen).length : items.length;
}

/** Tiêu đề tab kèm số mới ở đầu, vd "(3) Đơn hàng | Phúc Vị Foods"; 0 thì bỏ số. */
export function titleWithCount(title: string, unread: number): string {
  const base = title.replace(/^\(\d+\+?\)\s*/, '');
  return unread > 0 ? `(${unread > 99 ? '99+' : unread}) ${base}` : base;
}
