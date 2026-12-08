import { useEffect } from 'react';
import { plainDescription } from './productDescription';
import { useLocation } from 'react-router';
import { formatVnd } from './money';
import { formatTitle } from './pageTitle';

export const SITE_DESCRIPTION = 'Phúc Vị Foods: đặc sản và thực phẩm Việt tuyển chọn, giao tận nhà. Chương trình cộng tác viên nhận hoa hồng mỗi đơn.';

/** Ảnh chia sẻ mặc định khi trang không có ảnh riêng. */
export const DEFAULT_SHARE_IMAGE = '/images/phuc-vi-home-hero.png';

export interface PageMeta {
  /** Tên trang; chưa có (đang tải dữ liệu) thì giữ nguyên thẻ mặc định. */
  title?: string | null;
  description?: string | null;
  /** Ảnh chia sẻ: đường dẫn tương đối hoặc link http(s). */
  image?: string | null;
  type?: 'website' | 'article' | 'product';
}

/** Mô tả gọn cho Google và thẻ chia sẻ: bỏ xuống dòng và khoảng trắng thừa, cắt ở ranh giới từ quanh 160 ký tự. */
export function cleanDescription(text: string | null | undefined, max = 160): string {
  const t = (text ?? '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:–-]+$/, '')}…`;
}

/** Đưa ảnh/đường dẫn về địa chỉ tuyệt đối (Zalo, Facebook, Google không hiểu đường dẫn tương đối). Link lạ thì null. */
export function absoluteUrl(url: string | null | undefined, origin: string): string | null {
  const u = (url ?? '').trim();
  if (!u) return null;
  if (/^https?:\/\//i.test(u)) return u;
  if (u.startsWith('//')) return null; // không đoán giao thức
  if (u.startsWith('/')) return `${origin.replace(/\/+$/, '')}${u}`;
  return null;
}

/** Mô tả sản phẩm cho meta: ưu tiên mô tả của admin, thiếu thì tự ghép từ tên, quy cách và giá. */
export function productDescription(p: { name: string; unit: string | null; price: number; description: string | null }): string {
  const own = cleanDescription(plainDescription(p.description));
  if (own) return own;
  return cleanDescription(`Mua ${p.name}${p.unit ? ` (${p.unit})` : ''} giá ${formatVnd(p.price)}, giao tận nhà. Đặc sản Việt tuyển chọn từ Phúc Vị Foods.`);
}

const PRIVATE_PREFIXES = ['/admin', '/affiliate/account', '/cart', '/checkout', '/account', '/orders', '/login', '/register', '/forgot-password', '/reset-password', '/wishlist', '/search', '/landing-preview'];

/** Trang không nên xuất hiện trên Google: khu quản trị, tài khoản, giỏ hàng, thanh toán, tra cứu đơn, đăng nhập, tìm kiếm. */
export function isPrivatePath(pathname: string): boolean {
  const p = pathname.replace(/\/+$/, '') || '/';
  return PRIVATE_PREFIXES.some((x) => p === x || p.startsWith(`${x}/`)) || p === '/affiliate/register';
}

type Kind = 'name' | 'property';
interface Tag { kind: Kind; key: string; content: string }

/** Các thẻ meta cần đặt cho một trang. */
export function buildTags(meta: PageMeta, origin: string): Tag[] {
  const title = formatTitle(meta.title);
  const desc = cleanDescription(meta.description);
  const image = absoluteUrl(meta.image, origin) ?? absoluteUrl(DEFAULT_SHARE_IMAGE, origin);
  const tags: Tag[] = [
    { kind: 'property', key: 'og:title', content: title },
    { kind: 'property', key: 'og:type', content: meta.type ?? 'website' },
    { kind: 'name', key: 'twitter:card', content: image ? 'summary_large_image' : 'summary' },
  ];
  if (desc) { tags.push({ kind: 'name', key: 'description', content: desc }, { kind: 'property', key: 'og:description', content: desc }); }
  if (image) tags.push({ kind: 'property', key: 'og:image', content: image });
  return tags;
}

const find = (kind: Kind, key: string): HTMLMetaElement | null => document.head.querySelector(`meta[${kind}="${key}"]`);

function write(kind: Kind, key: string, content: string | null): void {
  let el = find(kind, key);
  if (content === null) { el?.remove(); return; }
  if (!el) { el = document.createElement('meta'); el.setAttribute(kind, key); document.head.appendChild(el); }
  el.setAttribute('content', content);
}

function writeCanonical(href: string | null): void {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (href === null) { el?.remove(); return; }
  if (!el) { el = document.createElement('link'); el.rel = 'canonical'; document.head.appendChild(el); }
  el.href = href;
}

const MANAGED: Array<[Kind, string]> = [['property', 'og:title'], ['property', 'og:type'], ['property', 'og:description'], ['property', 'og:image'], ['property', 'og:url'], ['name', 'description'], ['name', 'twitter:card']];

/** Đặt meta riêng cho trang (mô tả, thẻ chia sẻ, địa chỉ chuẩn) và trả về mặc định của index.html khi rời trang. */
export function usePageMeta(meta: PageMeta, enabled: boolean = Boolean(meta.title)): void {
  const { title, description, image, type } = meta;
  useEffect(() => {
    if (!enabled) return; // đang tải: giữ mặc định
    const saved = MANAGED.map(([k, key]) => [k, key, find(k, key)?.getAttribute('content') ?? null] as const);
    const canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href ?? null;
    const origin = window.location.origin;
    const url = `${origin}${window.location.pathname}`;
    document.title = formatTitle(title);
    for (const t of buildTags({ title, description, image, type }, origin)) write(t.kind, t.key, t.content);
    write('property', 'og:url', url);
    writeCanonical(url);
    return () => {
      for (const [k, key, content] of saved) write(k, key, content);
      writeCanonical(canonical);
    };
  }, [enabled, title, description, image, type]);
}

/** Trang riêng tư (xem isPrivatePath) báo công cụ tìm kiếm không lập chỉ mục. Gọi một lần ở mỗi khung chung (cửa hàng, quản trị, khu CTV). */
export function useRobotsMeta(): void {
  const { pathname } = useLocation();
  useEffect(() => { write('name', 'robots', isPrivatePath(pathname) ? 'noindex, nofollow' : null); }, [pathname]);
}
