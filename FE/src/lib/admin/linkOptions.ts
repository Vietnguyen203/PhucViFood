import { INFO_PAGES } from '../infoPages';
import { PRICE_RANGES } from '../priceRange';
import { HOTLINE } from '../siteLinks';

/**
 * Danh sách trang có sẵn để admin chọn làm đích bấm (nút landing, banner, lối tắt...). Ô vẫn cho gõ tay link ngoài
 * (Zalo, http) hay tel:; danh sách chỉ để chọn nhanh và tránh gõ sai đường dẫn.
 */
export type LinkGroup = 'Trang' | 'Chọn theo giá' | 'Danh mục' | 'Sản phẩm' | 'Tin tức' | 'Landing page' | 'Liên hệ';
export interface LinkOption { value: string; label: string; group: LinkGroup }

/** Thứ tự nhóm trong danh sách xổ xuống. */
export const LINK_GROUPS: LinkGroup[] = ['Trang', 'Chọn theo giá', 'Danh mục', 'Sản phẩm', 'Tin tức', 'Landing page', 'Liên hệ'];

/** Trang cố định của cửa hàng (theo routes.tsx) và các trang thông tin. */
export const STATIC_LINKS: LinkOption[] = [
  { value: '/', label: 'Trang chủ', group: 'Trang' },
  { value: '/#best-sellers', label: 'Trang chủ: sản phẩm bán chạy', group: 'Trang' },
  { value: '/products', label: 'Tất cả sản phẩm', group: 'Trang' },
  { value: '/search', label: 'Tìm kiếm sản phẩm', group: 'Trang' },
  { value: '/news', label: 'Tin tức', group: 'Trang' },
  { value: '/affiliate', label: 'Chương trình CTV', group: 'Trang' },
  { value: '/orders', label: 'Tra cứu đơn', group: 'Trang' },
  { value: '/cart', label: 'Giỏ hàng', group: 'Trang' },
  { value: '/wishlist', label: 'Yêu thích', group: 'Trang' },
  ...INFO_PAGES.map((p) => ({ value: `/info/${p.slug}`, label: p.label, group: 'Trang' as const })),
  ...PRICE_RANGES.map((r) => ({ value: `/search?gia=${r.key}`, label: r.label, group: 'Chọn theo giá' as const })),
  { value: HOTLINE.tel, label: `Gọi hotline ${HOTLINE.display}`, group: 'Liên hệ' },
];

export interface LinkSources {
  categories: Array<{ name: string; slug: string }>;
  products: Array<{ name: string; slug: string }>;
  articles: Array<{ title: string; slug: string }>;
  landings: Array<{ title: string; slug: string; isPublished: boolean }>;
}

/** Ghép trang cố định với danh mục, sản phẩm, bài viết, landing page đang có. Landing chưa bật hiển thị ghi rõ "(nháp)". */
export function buildLinkOptions(s: LinkSources): LinkOption[] {
  return [
    ...STATIC_LINKS,
    ...s.categories.map((c) => ({ value: `/categories/${c.slug}`, label: c.name, group: 'Danh mục' as const })),
    ...s.products.map((p) => ({ value: `/products/${p.slug}`, label: p.name, group: 'Sản phẩm' as const })),
    ...s.articles.map((a) => ({ value: `/news/${a.slug}`, label: a.title, group: 'Tin tức' as const })),
    ...s.landings.map((l) => ({ value: `/landing/${l.slug}`, label: l.isPublished ? l.title : `${l.title} (nháp)`, group: 'Landing page' as const })),
  ];
}

/** Chữ thường, bỏ dấu tiếng Việt: gõ "qua tet" vẫn tìm ra "Quà Tết". */
export function foldText(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().trim();
}

/** Lọc theo tên hoặc đường dẫn; ô trống hoặc đang đúng một đích có sẵn thì hiện tất cả. Giữ thứ tự nhóm. */
export function filterLinkOptions(options: readonly LinkOption[], query: string): LinkOption[] {
  const q = foldText(query);
  const sorted = [...options].sort((a, b) => LINK_GROUPS.indexOf(a.group) - LINK_GROUPS.indexOf(b.group));
  if (!q || options.some((o) => o.value === query.trim())) return sorted;
  const words = q.split(/\s+/);
  return sorted.filter((o) => { const hay = `${foldText(o.label)} ${o.value.toLowerCase()}`; return words.every((w) => hay.includes(w)); });
}

/** Mô tả ngắn đích đang nhập, hiện dưới ô: tên trang có sẵn, link ngoài, gọi điện, hoặc trang chưa có trong danh sách. */
export function describeLink(value: string, options: readonly LinkOption[]): string | null {
  const v = value.trim();
  if (!v) return null;
  const hit = options.find((o) => o.value === v);
  if (hit) return `${hit.group}: ${hit.label}`;
  if (/^https?:\/\//i.test(v)) return 'Link ngoài, mở tab mới';
  if (/^tel:/i.test(v)) return 'Gọi điện';
  if (v.startsWith('/')) return 'Trang trong cửa hàng (không có trong danh sách)';
  return null;
}
