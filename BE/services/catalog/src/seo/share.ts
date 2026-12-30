import { formatVnd } from '@phucvi/shared-library/mail';

/**
 * Trang xem trước cho bot chia sẻ link (Facebook, Zalo, Telegram...): các bot này không chạy JavaScript nên không thấy
 * thẻ meta mà giao diện React đặt. .htaccess (và Caddy) chỉ chuyển request của bot vào đây; khách thật vẫn nhận web như cũ.
 * Quy tắc tiêu đề, mô tả, ảnh giống FE/src/lib/seo.ts để bản xem trước khớp với trang thật.
 */

export const SITE_NAME = 'Phúc Vị Foods';
export const SITE_DESCRIPTION = 'Phúc Vị Foods: đặc sản và thực phẩm Việt tuyển chọn, giao tận nhà. Chương trình cộng tác viên nhận hoa hồng mỗi đơn.';
/** Ảnh chia sẻ mặc định (nằm trong bản build giao diện). */
export const DEFAULT_SHARE_IMAGE = '/images/phuc-vi-home-hero.png';
/** Tham số đánh dấu "đã qua trang xem trước": .htaccess thấy tham số này thì trả web bình thường (tránh vòng lặp). */
export const PASS_PARAM = 'pv';

export type ShareTarget = { kind: 'product' | 'article' | 'landing'; slug: string } | { kind: 'other' };

const KIND_BY_SEGMENT = { products: 'product', news: 'article', landing: 'landing' } as const;

/** Trang được chia sẻ. Link CTV `/r/{mã}?to=/products/{slug}` xem như trang đích `to`. */
export function shareTarget(path: string, to?: string): ShareTarget {
  const page = /^\/r\/[^/]+\/?$/.test(path) ? (to ?? '') : path;
  const m = /^\/(products|news|landing)\/([^/?#]+)\/?$/.exec(page);
  if (!m) return { kind: 'other' };
  let slug: string;
  try { slug = decodeURIComponent(m[2]).toLowerCase(); } catch { return { kind: 'other' }; }
  if (!/^[a-z0-9-]{1,200}$/.test(slug)) return { kind: 'other' };
  return { kind: KIND_BY_SEGMENT[m[1] as keyof typeof KIND_BY_SEGMENT], slug };
}

/** "{trang} | Phúc Vị Foods"; không có tên trang thì tiêu đề mặc định của cửa hàng. */
export const formatTitle = (page?: string | null): string => (page?.trim() ? `${page.trim()} | ${SITE_NAME}` : `${SITE_NAME} - Hương Vị Của Hạnh Phúc`);

/** Bỏ xuống dòng, khoảng trắng thừa; cắt ở ranh giới từ quanh 160 ký tự. */
export function cleanDescription(text: string | null | undefined, max = 160): string {
  const t = (text ?? '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:–-]+$/, '')}…`;
}

/** Mô tả sản phẩm dạng chữ trơn: bỏ ##, gạch đầu dòng, ký hiệu đậm/nghiêng/gạch chân. */
export function plainText(raw: string | null | undefined): string {
  return (raw ?? '')
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*#{1,3}\s+(\S.*)$/, '$1').replace(/^\s*[-•]\s+(\S.*)$/, '$1').replace(/(\*\*|__|\*|_)(\S(?:.*?\S)?)\1/g, '$2'))
    .join('\n');
}

/** Ưu tiên mô tả của admin; thiếu thì ghép từ tên, quy cách và giá. */
export function productDescription(p: { name: string; unit: string | null; price: number; description: string | null }): string {
  const own = cleanDescription(plainText(p.description));
  if (own) return own;
  return cleanDescription(`Mua ${p.name}${p.unit ? ` (${p.unit})` : ''} giá ${formatVnd(p.price)}, giao tận nhà. Đặc sản Việt tuyển chọn từ Phúc Vị Foods.`);
}

/** Địa chỉ tuyệt đối (bot không hiểu đường dẫn tương đối); link lạ thì null. */
export function absoluteUrl(url: string | null | undefined, base: string): string | null {
  const u = (url ?? '').trim();
  if (!u) return null;
  if (/^https?:\/\//i.test(u)) return u;
  if (u.startsWith('//')) return null;
  if (u.startsWith('/')) return `${base.replace(/\/+$/, '')}${u}`;
  return null;
}

/**
 * Đường dẫn + query đúng như khách chia sẻ (bỏ tham số pv và fbclid). Link CTV giữ nguyên mã và `to`,
 * để Facebook/Zalo dẫn khách qua link giới thiệu (không mất ghi nhận cho CTV).
 */
export function sharedPath(path: string, query: Record<string, unknown>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (k === 'path' || k === PASS_PARAM || k === 'fbclid' || typeof v !== 'string') continue;
    qs.append(k, v);
  }
  const s = qs.toString();
  return s ? `${path}?${s}` : path;
}

export interface ShareMeta {
  title: string;
  description: string;
  image: string | null;
  type: 'website' | 'article' | 'product';
  /** Địa chỉ tuyệt đối của link được chia sẻ (og:url). */
  url: string;
  /** Đường dẫn để người thật lỡ bị nhận nhầm là bot được chuyển về web bình thường. */
  passPath: string;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Thẻ meta mô tả và chia sẻ của một trang (dùng chung cho trang xem trước và trang cho bot tìm kiếm). */
function metaTags(m: Omit<ShareMeta, 'passPath'>): string {
  const tags: Array<[string, string, string]> = [
    ['name', 'description', m.description],
    ['property', 'og:site_name', SITE_NAME],
    ['property', 'og:locale', 'vi_VN'],
    ['property', 'og:type', m.type],
    ['property', 'og:title', m.title],
    ['property', 'og:description', m.description],
    ['property', 'og:url', m.url],
    ...(m.image ? [['property', 'og:image', m.image] as [string, string, string]] : []),
    ['name', 'twitter:card', m.image ? 'summary_large_image' : 'summary'],
  ];
  return tags.filter(([, , v]) => v).map(([attr, key, v]) => `<meta ${attr}="${key}" content="${esc(v)}">`).join('\n');
}

export function buildShareHtml(m: ShareMeta): string {
  const meta = metaTags(m);
  // Bot không chạy JavaScript; trình duyệt thật (nhận nhầm là bot) thì chuyển ngay về web bình thường.
  const script = JSON.stringify(m.passPath).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<title>${esc(m.title)}</title>
${meta}
<script>location.replace(${script})</script>
</head>
<body><p><a href="${esc(m.passPath)}">${esc(m.title)}</a></p><p>${esc(m.description)}</p></body>
</html>
`;
}

/** Đường dẫn qua trang xem trước: thêm pv=1 để .htaccess trả web bình thường. */
export const passPath = (shared: string): string => `${shared}${shared.includes('?') ? '&' : '?'}${PASS_PARAM}=1`;

/** Bot công cụ tìm kiếm: .htaccess/Caddy chuyển các bot này vào /seo/page (giữ giống FE/public/.htaccess, infra/Caddyfile). */
export const SEARCH_BOT_UA = /googlebot|google-inspectiontool|bingbot|coccocbot|applebot|duckduckbot|yandexbot/i;

export interface PageContent extends Omit<ShareMeta, 'passPath'> {
  /** Tên trang cho thẻ h1 (khác title: không có đuôi "| Phúc Vị Foods"). */
  heading: string;
  /** Giá đã định dạng (chỉ sản phẩm). */
  price?: string;
}

/**
 * index.html của web (giữ nguyên script, css) với tiêu đề, mô tả, canonical, thẻ og của trang và một khối nội dung chính
 * trong #root, để bot tìm kiếm thấy ngay mà không cần chạy JavaScript. React thay khối này khi chạy nên nội dung giống
 * hệt trang khách thấy. Mẫu index.html khác dự kiến (không có <title> hay #root rỗng) thì trả null.
 */
export function buildPageHtml(indexHtml: string, m: PageContent): string | null {
  if (!/<title>[^<]*<\/title>/.test(indexHtml) || !indexHtml.includes('<div id="root"></div>')) return null;
  const head = indexHtml
    .replace(/\s*<meta (?:name="description"|property="og:[\w:]+"|name="twitter:[\w:]+")[^>]*>/g, '')
    .replace(/\s*<link rel="canonical"[^>]*>/g, '')
    .replace(/<title>[^<]*<\/title>/, () => `<title>${esc(m.title)}</title>\n${metaTags(m)}\n<link rel="canonical" href="${esc(m.url)}">`);
  const body = [
    `<h1>${esc(m.heading)}</h1>`,
    m.image ? `<img src="${esc(m.image)}" alt="${esc(m.heading)}">` : '',
    m.description ? `<p>${esc(m.description)}</p>` : '',
    m.price ? `<p>Giá: ${esc(m.price)}</p>` : '',
  ].join('');
  return head.replace('<div id="root"></div>', () => `<div id="root"><main>${body}</main></div>`);
}
