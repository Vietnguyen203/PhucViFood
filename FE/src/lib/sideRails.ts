import { api } from './api';
import { HOTLINE } from './siteLinks';

/** Một link trong dải dọc. url: trang trong cửa hàng (/...), link http(s) hoặc tel:số. */
export interface SideRailLink { label: string; url: string }

/** Nội dung một dải dọc hai bên trang chủ. Có ảnh thì cả dải là ảnh (bấm ra đích của nút). */
export interface SideRail {
  isVisible: boolean;
  title: string;
  body: string | null;
  imageUrl: string | null;
  ctaLabel: string | null;
  ctaUrl: string | null;
  links: SideRailLink[];
}

export interface SideRails { left: SideRail; right: SideRail }

/** Số link tối đa mỗi dải (khớp backend). */
export const MAX_RAIL_LINKS = 6;

/** Nội dung mặc định khi admin chưa lưu: trái là Chăm sóc khách hàng, phải là Đăng ký CTV. */
export const DEFAULT_SIDE_RAILS: SideRails = {
  left: {
    isVisible: true,
    title: 'Chăm sóc khách hàng',
    body: 'Cần hỗ trợ đặt hàng, giao hàng hay đổi trả? Gọi ngay cho Phúc Vị.',
    imageUrl: null,
    ctaLabel: HOTLINE.display,
    ctaUrl: HOTLINE.tel,
    links: [
      { label: 'Đơn hàng của tôi', url: '/account' },
      { label: 'Chính sách giao hàng', url: '/info/shipping' },
      { label: 'Đổi trả hàng', url: '/info/returns' },
      { label: 'Hình thức thanh toán', url: '/info/payment' },
    ],
  },
  right: {
    isVisible: true,
    title: 'Đăng ký cộng tác viên',
    body: 'Chia sẻ sản phẩm, nhận hoa hồng mỗi đơn. Tham gia miễn phí, không cần nhập hàng, Phúc Vị lo vận chuyển.',
    imageUrl: null,
    ctaLabel: 'Đăng ký CTV',
    ctaUrl: '/affiliate',
    links: [],
  },
};

type RawSideRails = Partial<SideRails> & { configured: boolean };

/** Chưa cấu hình thì dùng mặc định; đã lưu thì dùng đúng nội dung admin (dải tắt vẫn trả về, giao diện tự ẩn). */
export function resolveSideRails(raw: RawSideRails): SideRails {
  if (!raw.configured || !raw.left || !raw.right) return DEFAULT_SIDE_RAILS;
  return { left: raw.left, right: raw.right };
}

export async function fetchSideRails(signal?: AbortSignal): Promise<SideRails> {
  return resolveSideRails((await api<RawSideRails>('/public/site-contents/side-rails', { signal })).data);
}

export type RailTarget = { kind: 'internal'; to: string } | { kind: 'external'; href: string } | { kind: 'tel'; href: string } | { kind: 'none' };

/** Phân loại đích bấm: trang trong cửa hàng, link ngoài (tab mới), gọi điện, hoặc không bấm được (giá trị lạ). */
export function railTarget(url: string | null | undefined): RailTarget {
  const v = (url ?? '').trim();
  if (/^\/(?!\/)/.test(v)) return { kind: 'internal', to: v };
  if (/^tel:\+?[0-9]{6,15}$/.test(v)) return { kind: 'tel', href: v };
  if (/^https?:\/\/[^\s]+$/i.test(v)) return { kind: 'external', href: v };
  return { kind: 'none' };
}
