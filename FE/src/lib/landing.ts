import { api } from './api';
import { slugify } from './slug';
import type { Category, Product } from './types';

/**
 * Landing page (trang chiến dịch: Tết, Noel, quà doanh nghiệp...) admin ghép từ các khối, hiện ở /landing/<slug>.
 * Khuôn khối giống backend (catalog/src/landing-pages/blocks.ts); backend kiểm tra lại khi lưu.
 */
export type LandingBlock =
  | { type: 'hero'; eyebrow?: string; title: string; text?: string; imageUrl?: string; ctaLabel?: string; ctaUrl?: string; /** Dòng nhỏ dưới nút, vd "Bộ quà từ 150.000₫". */ note?: string; /** Kiểu banner cũ (cover, split, panel): còn trong dữ liệu trang cũ, không còn đổi giao diện, bỏ khi lưu. */ layout?: 'split' | 'cover' | 'panel' }
  | { type: 'text'; title?: string; text: string; imageUrl?: string; imageSide?: 'left' | 'right' }
  | { type: 'letter'; eyebrow?: string; title?: string; greeting?: string; text: string; signature?: string }
  | { type: 'audience'; title?: string; text?: string; items: Array<{ label: string; text?: string }>; imageUrl?: string; ctaLabel?: string; ctaUrl?: string }
  /** Quà doanh nghiệp: điểm mạnh khi đặt số lượng lớn (chỉ ghi điều có thật); đứng cạnh khối Tặng ai thì hai khung nằm cạnh nhau. */
  | { type: 'business'; title?: string; text?: string; items: Array<{ label: string; text?: string }>; imageUrl?: string; ctaLabel?: string; ctaUrl?: string }
  | { type: 'categories'; title?: string; text?: string; items: LandingCategoryItem[] }
  | { type: 'products'; title?: string; text?: string; productSlugs?: string[]; categorySlug?: string; limit?: number }
  | { type: 'links'; title?: string; text?: string; /** cards: thẻ lớn ảnh ở trên, nhãn góc, nút "Xem ngay"; mặc định ô ngang gọn. */ layout?: 'list' | 'cards'; items: LandingLinkItem[]; /** Kiểu thẻ: ô "Xem thêm" cuối hàng dẫn tới đây (vd trang tìm kiếm), chữ là moreLabel. */ moreLabel?: string; moreUrl?: string }
  | { type: 'features'; title?: string; items: Array<{ title: string; text?: string }> }
  | { type: 'testimonials'; title?: string; items: Array<{ name: string; role?: string; text: string; /** Số sao khách chấm (1-5); không có thì không hiện sao. */ rating?: number; /** Món khách đã mua. */ product?: string }> }
  | { type: 'countdown'; eyebrow?: string; title: string; text?: string; /** ISO 8601 có múi giờ, vd 2027-02-06T00:00:00+07:00. */ endsAt: string; /** Hiện khi đã hết giờ; để trống thì ẩn khối. */ endedText?: string; ctaLabel?: string; ctaUrl?: string }
  | { type: 'cta'; title: string; text?: string; ctaLabel: string; ctaUrl: string };

export interface LandingLinkItem { label: string; text?: string; linkUrl: string; imageUrl?: string; /** Nhãn góc thẻ (kiểu thẻ), vd "Bán chạy". */ badge?: string; /** Chữ trên nút của thẻ; trống thì "Xem ngay" (đích Zalo: "Nhắn Zalo tư vấn"). */ ctaLabel?: string;
  /** Sản phẩm bán của thẻ (set quà); khách xem chi tiết thấy giá và nút mua. */ productSlug?: string;
  /** Giá set quà (VND); lưu trang thì backend tự tạo / cập nhật combo của trang theo thẻ và ghi productSlug. */ price?: number; originalPrice?: number;
  /** Sản phẩm đó như khách thấy (chỉ có ở dữ liệu cho khách, khi sản phẩm còn bán). */ product?: Product }
/** Thẻ danh mục: chọn danh mục có sẵn; mô tả và ảnh riêng không bắt buộc (không có ảnh riêng thì dùng ảnh danh mục). */
export interface LandingCategoryItem { categorySlug: string; text?: string; imageUrl?: string }
export type LandingBlockType = LandingBlock['type'];

/** Khối như khách nhận: khối sản phẩm kèm sẵn sản phẩm đang bán (backend lọc). */
export type ResolvedBlock =
  | Exclude<LandingBlock, { type: 'products' | 'categories' }>
  | (Extract<LandingBlock, { type: 'products' }> & { products: Product[] })
  /** Khối danh mục kèm tên, ảnh lấy từ danh mục; danh mục đã ẩn, đã xóa bị bỏ. */
  | (Omit<Extract<LandingBlock, { type: 'categories' }>, 'items'> & { items: Array<LandingCategoryItem & { name: string }> });

/** Chủ đề màu theo sự kiện (giống LandingTheme ở backend); DEFAULT là màu thương hiệu. */
export type LandingTheme = 'DEFAULT' | 'TET' | 'MID_AUTUMN' | 'NOEL' | 'VALENTINE';
export const LANDING_THEMES: Array<{ value: LandingTheme; label: string }> = [
  { value: 'DEFAULT', label: 'Màu thương hiệu' },
  { value: 'TET', label: 'Tết: đỏ, vàng' },
  { value: 'VALENTINE', label: 'Valentine: hồng đỏ' },
  { value: 'MID_AUTUMN', label: 'Trung thu: cam, tím đêm' },
  { value: 'NOEL', label: 'Noel: xanh thông, đỏ' },
];
export function isLandingTheme(v: unknown): v is LandingTheme {
  return LANDING_THEMES.some((t) => t.value === v);
}

export interface PublicLandingPage {
  slug: string;
  title: string;
  theme: LandingTheme;
  seoDescription: string | null;
  coverImageUrl: string | null;
  backgroundImageUrl: string | null;
  backgroundOpacity: number;
  publishedAt: string | null;
  updatedAt: string;
  blocks: ResolvedBlock[];
}

export async function fetchLandingPage(slug: string, signal?: AbortSignal): Promise<PublicLandingPage> {
  return (await api<PublicLandingPage>(`/public/landing-pages/${encodeURIComponent(slug)}`, { signal })).data;
}

export type LandingTarget = { kind: 'anchor'; id: string } | { kind: 'internal'; to: string } | { kind: 'external'; href: string } | { kind: 'tel'; href: string } | { kind: 'none' };

/** Đích bấm: khối trên chính trang (#neo), trang trong cửa hàng (một dấu / đầu), link ngoài http(s) (mở tab mới), số điện thoại (tel:), còn lại coi như không bấm được. */
export function landingTarget(url: string | null | undefined): LandingTarget {
  const v = (url ?? '').trim();
  if (ANCHOR_RE.test(v)) return { kind: 'anchor', id: v.slice(1) };
  if (/^\/(?!\/)/.test(v)) return { kind: 'internal', to: v };
  if (/^https?:\/\/[^\s]+$/i.test(v)) return { kind: 'external', href: v };
  if (/^tel:\+?[0-9]{6,15}$/.test(v)) return { kind: 'tel', href: v };
  return { kind: 'none' };
}

/** Chữ trên nút của thẻ lớn: admin ghi thì dùng; không thì đích là Zalo thì mời nhắn tư vấn, còn lại "Xem ngay". */
export function cardButtonLabel(url: string | undefined, label?: string): string {
  if (label?.trim()) return label.trim();
  return isZaloUrl(url) ? 'Nhắn Zalo tư vấn' : 'Xem ngay';
}

/** Đích bấm là một khối trên chính trang này (#set-qua): bấm thì cuộn tới khối. */
export const ANCHOR_RE = /^#[a-z0-9-]{1,80}$/;

/**
 * Neo của từng khối trên trang khách (id để link #neo cuộn tới): theo tiêu đề khối, không có tiêu đề thì theo tên loại khối;
 * trùng thì thêm -2, -3. Đổi tiêu đề là đổi neo (checkRequired báo nút còn trỏ tới neo cũ).
 */
export function blockAnchors(blocks: readonly { type: LandingBlockType }[]): string[] {
  const used = new Map<string, number>();
  return blocks.map((b) => {
    const title = (b as { title?: string }).title?.trim();
    const base = slugify(title || BLOCK_INFO[b.type].label, 60) || b.type;
    const n = (used.get(base) ?? 0) + 1;
    used.set(base, n);
    return n === 1 ? base : `${base}-${n}`;
  });
}

export function isZaloUrl(url: string | undefined): boolean {
  return /^https?:\/\/(www\.)?zalo\.me\//i.test((url ?? '').trim());
}

/**
 * Thẻ set quà có ảnh, dẫn sang Zalo hoặc có sản phẩm bán: bấm mở cửa sổ xem ảnh lớn (nút ngoài thẻ "Xem chi tiết");
 * giá, nút mua và nút Zalo nằm trong cửa sổ.
 */
export function opensDetail(it: { linkUrl?: string; imageUrl?: string; product?: unknown }): boolean {
  return (isZaloUrl(it.linkUrl) || !!it.product) && !!it.imageUrl?.trim();
}

/** Khối không có gì để khách xem (giới thiệu không chữ không ảnh, sản phẩm/danh mục trống): trang khách bỏ qua, khối sau đẩy lên. */
export function isEmptyBlock(b: ResolvedBlock): boolean {
  switch (b.type) {
    case 'text': return blank(b.text) && blank(b.imageUrl);
    case 'products': return b.products.length === 0;
    case 'categories': return b.items.length === 0;
    default: return false;
  }
}

/** Tên hiển thị và mô tả của từng loại khối (cho trang admin). */
export const BLOCK_INFO: Record<LandingBlockType, { label: string; hint: string }> = {
  hero: { label: 'Đầu trang', hint: 'Tiêu đề lớn, ảnh và một nút chính.' },
  text: { label: 'Đoạn giới thiệu', hint: 'Câu chuyện, ý nghĩa bộ quà; có thể kèm ảnh.' },
  letter: { label: 'Thư ngỏ', hint: 'Lời ngỏ gửi khách theo dịp: lời chào, nội dung, chữ ký.' },
  categories: { label: 'Danh mục', hint: 'Thẻ ảnh lớn theo danh mục có sẵn; tên, ảnh, link lấy theo danh mục. Không bắt buộc: chưa chọn danh mục nào thì khách không thấy khối này.' },
  business: { label: 'Quà doanh nghiệp', hint: 'Điểm mạnh khi đặt số lượng lớn, chỉ ghi điều có thật. Đặt ngay sau khối Tặng ai thì hai khung nằm cạnh nhau.' },
  audience: { label: 'Tặng ai', hint: 'Gợi ý người nhận phù hợp (ông bà, đối tác...), có thể kèm ảnh và nút.' },
  products: { label: 'Sản phẩm', hint: 'Chọn từng sản phẩm hoặc lấy theo danh mục.' },
  links: { label: 'Ô dẫn đường', hint: 'Vd chọn theo khoảng giá, theo người nhận.' },
  features: { label: 'Cam kết', hint: 'Chỉ ghi điều đúng với chính sách thật của cửa hàng.' },
  testimonials: { label: 'Cảm nhận khách hàng', hint: 'Chỉ nhập cảm nhận có thật, có sự đồng ý của khách.' },
  countdown: { label: 'Đếm ngược', hint: 'Đếm tới ngày giờ đặt sẵn, vd hạn đặt quà kịp giao trước Tết.' },
  cta: { label: 'Kêu gọi liên hệ', hint: 'Vd đặt quà doanh nghiệp: gọi hotline, nhắn Zalo.' },
};
export const BLOCK_TYPES = Object.keys(BLOCK_INFO) as LandingBlockType[];

/** Khối mới để admin điền (trường bắt buộc để trống, backend báo nếu chưa điền). */
export function emptyBlock(type: LandingBlockType): LandingBlock {
  switch (type) {
    case 'hero': return { type, title: '' };
    case 'text': return { type, text: '', imageSide: 'right' };
    case 'letter': return { type, text: '' };
    case 'audience': return { type, items: [{ label: '' }] };
    case 'business': return { type, items: [{ label: '' }] };
    case 'categories': return { type, items: [{ categorySlug: '' }] };
    case 'products': return { type, productSlugs: [] };
    case 'links': return { type, items: [{ label: '', linkUrl: '' }] };
    case 'features': return { type, items: [{ title: '' }] };
    case 'testimonials': return { type, items: [{ name: '', text: '' }] };
    case 'countdown': return { type, title: '', endsAt: '' };
    case 'cta': return { type, title: '', ctaLabel: '', ctaUrl: '' };
  }
}

type PanelBlock = Extract<ResolvedBlock, { type: 'audience' | 'business' }>;
export type BlockGroup =
  | { kind: 'one'; index: number; block: ResolvedBlock }
  | { kind: 'pair'; index: number; a: PanelBlock; bIndex: number; b: PanelBlock }
  | { kind: 'band'; index: number; features: Extract<ResolvedBlock, { type: 'features' }>; bIndex: number; cta: Extract<ResolvedBlock, { type: 'cta' }> };

/**
 * Ghép khối để bày trí trang khách (index, bIndex = vị trí gốc của khối trong trang):
 * khối trống bị bỏ qua (khối sau đẩy lên, xem isEmptyBlock); Tặng ai + Quà doanh nghiệp liền nhau thành hai khung cạnh nhau;
 * Cam kết + Kêu gọi liên hệ liền nhau thành dải cuối trang.
 */
export function groupBlocks(blocks: readonly ResolvedBlock[]): BlockGroup[] {
  const panel = (x: ResolvedBlock | undefined): x is PanelBlock => x?.type === 'audience' || x?.type === 'business';
  const shown = blocks.map((block, index) => ({ block, index })).filter((x) => !isEmptyBlock(x.block));
  const out: BlockGroup[] = [];
  for (let k = 0; k < shown.length; k++) {
    const { block: a, index } = shown[k];
    const next = shown[k + 1];
    const b = next?.block;
    if (panel(a) && panel(b) && a.type !== b.type) { out.push({ kind: 'pair', index, a, bIndex: next.index, b }); k++; continue; }
    if (a.type === 'features' && b?.type === 'cta') { out.push({ kind: 'band', index, features: a, bIndex: next.index, cta: b }); k++; continue; }
    out.push({ kind: 'one', index, block: a });
  }
  return out;
}

/** Khối chính mọi landing page đều có (Banner, Giới thiệu, Sản phẩm): kéo đổi chỗ được, không xóa được. Danh mục là khối thêm tùy ý. */
export const CORE_BLOCKS: readonly LandingBlockType[] = ['hero', 'text', 'products'];
export const CORE_LABELS: Record<string, string> = { hero: 'Banner', text: 'Giới thiệu', products: 'Sản phẩm' };

/**
 * Đưa các khối chính lên đầu: lấy khối cùng loại đầu tiên đang có (giữ nội dung), thiếu thì thêm khối trống;
 * các khối còn lại giữ thứ tự cũ, nằm sau. Dùng khi mở trang cũ hoặc chọn mẫu.
 */
export function withCoreBlocks(blocks: readonly LandingBlock[]): LandingBlock[] {
  const used = new Set<number>();
  const core = CORE_BLOCKS.map((t) => {
    const i = blocks.findIndex((b, j) => b.type === t && !used.has(j));
    if (i === -1) return emptyBlock(t);
    used.add(i);
    return blocks[i];
  });
  return [...core, ...blocks.filter((_, j) => !used.has(j))];
}

/**
 * Mở trang để sửa: giữ nguyên thứ tự admin đã kéo; thiếu khối chính nào (Banner, Giới thiệu, Sản phẩm)
 * thì thêm khối trống lên đầu để admin thấy mà điền. Trang mới (chưa có khối) dùng thứ tự chuẩn của withCoreBlocks.
 */
export function ensureCoreBlocks(blocks: readonly LandingBlock[]): LandingBlock[] {
  if (blocks.length === 0) return withCoreBlocks([]);
  const missing = CORE_BLOCKS.filter((t) => !blocks.some((b) => b.type === t)).map((t) => emptyBlock(t));
  return [...missing, ...blocks];
}

/** Vị trí các khối chính trong danh sách: khối đầu tiên của mỗi loại chính (kéo đổi chỗ được, không xóa được). */
export function coreBlockIndexes(blocks: readonly LandingBlock[]): Set<number> {
  const out = new Set<number>();
  for (const t of CORE_BLOCKS) { const i = blocks.findIndex((b) => b.type === t); if (i !== -1) out.add(i); }
  return out;
}

/** Đổi chỗ phần tử i lên (-1) hoặc xuống (+1); ra ngoài danh sách thì giữ nguyên. */
export function moveItem<T>(list: readonly T[], i: number, dir: -1 | 1): T[] {
  const j = i + dir;
  if (i < 0 || i >= list.length || j < 0 || j >= list.length) return [...list];
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** Kéo thả: đưa phần tử ở from tới vị trí to (chỉ số trong danh sách sau khi đổi). Chỉ số sai thì giữ nguyên. */
export function moveTo<T>(list: readonly T[], from: number, to: number): T[] {
  if (from < 0 || from >= list.length || to < 0 || to >= list.length || from === to) return [...list];
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** Thả lên nửa trên (after=false) hay nửa dưới (after=true) của khối over: vị trí mới của khối đang kéo from. */
export function dropIndex(from: number, over: number, after: boolean): number {
  const insert = over + (after ? 1 : 0);
  return insert > from ? insert - 1 : insert;
}

/** Tên trường dễ đọc cho admin. */
const FIELD_LABELS: Record<string, string> = {
  eyebrow: 'Nhãn nhỏ', title: 'Tiêu đề', text: 'Nội dung', imageUrl: 'Ảnh', imageSide: 'Vị trí ảnh', ctaLabel: 'Chữ trên nút', ctaUrl: 'Đích bấm của nút',
  productSlugs: 'Sản phẩm', categorySlug: 'Danh mục', limit: 'Số sản phẩm', items: 'Danh sách', label: 'Tên ô', linkUrl: 'Đích bấm', name: 'Tên khách', role: 'Mô tả khách', type: 'Loại khối',
  layout: 'Kiểu hiển thị', note: 'Dòng ghi chú', badge: 'Nhãn góc', greeting: 'Lời chào', signature: 'Chữ ký', endsAt: 'Đếm tới lúc', endedText: 'Chữ khi hết giờ', rating: 'Số sao', product: 'Món đã mua', moreLabel: 'Chữ ô Xem thêm', moreUrl: 'Đích ô Xem thêm',
};

/** "items[1].label: bắt buộc" thành "Mục 2 · Tên ô: bắt buộc". */
function humanize(rest: string): string {
  const m = /^(?:items\[(\d+)\]\.)?([A-Za-z]+)\s*:\s*(.*)$/.exec(rest);
  if (!m) return rest.replace(/^:\s*/, '');
  const field = FIELD_LABELS[m[2]] ?? m[2];
  return `${m[1] !== undefined ? `Mục ${Number(m[1]) + 1} · ` : ''}${field}: ${m[3]}`;
}

/** Một chỗ cần sửa trong khối: `path` là trường trong khối ("title", "items[0].label"); "" là cả khối. */
export interface BlockIssue { block: number; path: string; message: string }

const REQUIRED = 'bắt buộc';
const blank = (v: string | undefined) => !v || !v.trim();

/**
 * Kiểm tra trường bắt buộc ngay ở trình duyệt, cùng quy tắc với backend (catalog/src/landing-pages/blocks.ts), để báo
 * đúng ô thiếu trước khi gửi. Backend vẫn kiểm tra lại (độ dài, dạng link...).
 */
export function checkRequired(blocks: readonly LandingBlock[]): BlockIssue[] {
  const out: BlockIssue[] = [];
  const need = (block: number, path: string, v: string | undefined) => { if (blank(v)) out.push({ block, path, message: REQUIRED }); };
  // Để trống chữ trên nút là không có nút (đích bấm bỏ qua, xem dropEmptyButtons); có chữ thì phải có đích bấm.
  const pair = (block: number, label: string | undefined, url: string | undefined) => {
    if (!blank(label) && blank(url)) out.push({ block, path: 'ctaUrl', message: 'nút cần đủ cả chữ trên nút và đích bấm' });
  };
  // Nút dẫn tới một khối trên trang (#neo) mà khối đó đã đổi tiêu đề hoặc bị xóa.
  const anchors = new Set(blockAnchors(blocks));
  const anchor = (block: number, path: string, url: string | undefined) => {
    const v = url?.trim() ?? '';
    if (ANCHOR_RE.test(v) && !anchors.has(v.slice(1))) out.push({ block, path, message: 'khối được dẫn tới không còn (đã đổi tiêu đề hoặc đã xóa), chọn lại' });
  };
  blocks.forEach((b, i) => {
    switch (b.type) {
      case 'hero': case 'audience': case 'business': case 'countdown': case 'cta': anchor(i, 'ctaUrl', b.ctaUrl); break;
      case 'links': b.items.forEach((it, j) => anchor(i, `items[${j}].linkUrl`, it.linkUrl)); anchor(i, 'moreUrl', b.moreUrl); break;
    }
    switch (b.type) {
      case 'hero':
        need(i, 'title', b.title);
        pair(i, b.ctaLabel, b.ctaUrl);
        break;
      // Giới thiệu, Sản phẩm để trống được: trang khách bỏ qua khối trống (xem isEmptyBlock).
      case 'letter': need(i, 'text', b.text); break;
      case 'audience': case 'business': b.items.forEach((it, j) => need(i, `items[${j}].label`, it.label)); pair(i, b.ctaLabel, b.ctaUrl); break;
      // Danh mục không bắt buộc: thẻ chưa chọn danh mục bị bỏ khi lưu (blocksForSave).
      case 'links': b.items.forEach((it, j) => { need(i, `items[${j}].label`, it.label); need(i, `items[${j}].linkUrl`, it.linkUrl); }); break;
      case 'features': b.items.forEach((it, j) => need(i, `items[${j}].title`, it.title)); break;
      case 'testimonials': b.items.forEach((it, j) => { need(i, `items[${j}].name`, it.name); need(i, `items[${j}].text`, it.text); }); break;
      case 'countdown': need(i, 'title', b.title); need(i, 'endsAt', b.endsAt); pair(i, b.ctaLabel, b.ctaUrl); break;
      case 'cta': need(i, 'title', b.title); need(i, 'ctaLabel', b.ctaLabel); need(i, 'ctaUrl', b.ctaUrl); break;
    }
  });
  return out;
}

/**
 * Chuẩn hóa trước khi lưu: bỏ nút không có chữ (xem dropEmptyButtons), bỏ thẻ danh mục chưa chọn danh mục, và bỏ kiểu banner cũ (mọi banner giờ cùng một bày trí,
 * giữ trường layout cũ có thể làm backend đòi ảnh cho kiểu ảnh tràn).
 */
export function blocksForSave(blocks: readonly LandingBlock[]): LandingBlock[] {
  return dropEmptyButtons(blocks).map((b) => {
    if (b.type === 'categories') return { ...b, items: b.items.filter((it) => !blank(it.categorySlug)) };
    if (b.type !== 'hero' || b.layout === undefined) return b;
    const { layout: _layout, ...rest } = b;
    return rest;
  });
}

/** Khối có nút không bắt buộc (đầu trang, tặng ai, đếm ngược): chữ trên nút trống thì bỏ luôn đích bấm trước khi lưu, coi như không có nút. */
export function dropEmptyButtons(blocks: readonly LandingBlock[]): LandingBlock[] {
  return blocks.map((b) => {
    if ((b.type === 'hero' || b.type === 'audience' || b.type === 'business' || b.type === 'countdown') && blank(b.ctaLabel)) {
      const { ctaLabel: _label, ctaUrl: _url, ...rest } = b;
      return rest as LandingBlock;
    }
    return b;
  });
}

/** Lỗi cả khối mà backend trả: gắn về ô liên quan để còn đánh dấu và nhảy tới. */
const WHOLE_BLOCK_FIELD: Array<[RegExp, (b: LandingBlock | undefined) => string]> = [
  [/ảnh tràn cần có ảnh/, () => 'imageUrl'],
  [/chọn ít nhất một sản phẩm/, () => 'productSlugs'],
  [/nút cần đủ/, (b) => (b && 'ctaLabel' in b && blank(b.ctaLabel) ? 'ctaLabel' : 'ctaUrl')],
];

/** Lỗi backend cho trường blocks ("blocks[2].items[0].label: bắt buộc") thành từng chỗ cần sửa; lỗi không theo khối để riêng. */
export function parseBlockIssues(messages: readonly string[], blocks: readonly LandingBlock[]): { general: string[]; issues: BlockIssue[] } {
  const general: string[] = [];
  const issues: BlockIssue[] = [];
  for (const m of messages) {
    const hit = /^blocks\[(\d+)\](?:\.([A-Za-z]+(?:\[\d+\]\.[A-Za-z]+)?))?\s*:\s*(.*)$/.exec(m);
    if (!hit) { general.push(m.replace(/^blocks:\s*/, '')); continue; }
    const block = Number(hit[1]);
    const path = hit[2] ?? WHOLE_BLOCK_FIELD.find(([re]) => re.test(hit[3]))?.[1](blocks[block]) ?? '';
    issues.push({ block, path, message: hit[3] });
  }
  return { general, issues };
}

/** Câu dễ đọc cho một chỗ cần sửa, vd "Mục 2 · Tên ô: bắt buộc". */
export function describeIssue(i: BlockIssue): string {
  return i.path ? humanize(`${i.path}: ${i.message}`) : i.message;
}

/** Dữ liệu tạo bản sao của một trang: cùng khối và ảnh chia sẻ, tên thêm "(bản sao)", đường dẫn tự sinh từ tên mới, luôn là bản nháp. */
export function duplicateBody(p: { title: string; theme: LandingTheme; seoDescription: string | null; coverImageUrl: string | null; backgroundImageUrl?: string | null; backgroundOpacity?: number; blocks: LandingBlock[] }) {
  const suffix = ' (bản sao)';
  return {
    title: `${p.title.slice(0, 200 - suffix.length)}${suffix}`, theme: p.theme,
    seoDescription: p.seoDescription ?? '', coverImageUrl: p.coverImageUrl ?? '', blocks: p.blocks, isPublished: false,
    ...(p.backgroundImageUrl ? { backgroundImageUrl: p.backgroundImageUrl, backgroundOpacity: p.backgroundOpacity ?? DEFAULT_BACKGROUND_OPACITY } : {}),
  };
}

/** Khối sản phẩm lấy theo danh mục mà không đặt số lượng thì hiện chừng này (giống backend). */
export const DEFAULT_CATEGORY_LIMIT = 8;

export interface ProductSource {
  /** Sản phẩm đang bán theo slug; không có hoặc đã ẩn thì null. */
  bySlug: (slug: string) => Promise<Product | null>;
  /** Sản phẩm mới nhất của danh mục (theo slug danh mục). */
  byCategory: (categorySlug: string, limit: number) => Promise<Product[]>;
  /** Danh mục đang hiện (cho khối danh mục). */
  categories: () => Promise<Category[]>;
}

/**
 * Gắn sản phẩm vào khối sản phẩm ở phía giao diện (cho khung xem trước khi chưa lưu), cùng quy tắc với backend:
 * sản phẩm chọn tay giữ thứ tự, bỏ sản phẩm không còn bán; không chọn thì lấy theo danh mục.
 */
export async function resolveBlocks(blocks: readonly LandingBlock[], src: ProductSource): Promise<ResolvedBlock[]> {
  return Promise.all(blocks.map(async (b): Promise<ResolvedBlock> => {
    if (b.type === 'categories') {
      const bySlug = new Map((await src.categories().catch(() => [] as Category[])).map((c) => [c.slug, c]));
      return { ...b, items: b.items.flatMap((it) => { const c = bySlug.get(it.categorySlug); return c ? [{ ...it, name: c.name, imageUrl: it.imageUrl || c.imageUrl || undefined }] : []; }) };
    }
    if (b.type !== 'products') return b;
    if (b.productSlugs?.length) {
      const found = await Promise.all(b.productSlugs.map((s) => src.bySlug(s).catch(() => null)));
      return { ...b, products: found.filter((p): p is Product => p !== null).slice(0, b.limit ?? b.productSlugs.length) };
    }
    if (!b.categorySlug) return { ...b, products: [] };
    return { ...b, products: await src.byCategory(b.categorySlug, b.limit ?? DEFAULT_CATEGORY_LIMIT).catch(() => []) };
  }));
}

/** Tin nhắn trang admin gửi sang khung xem trước (cùng nguồn). */
export const PREVIEW_MESSAGE = 'pv-landing-preview';
export interface PreviewMessage { type: typeof PREVIEW_MESSAGE; title: string; theme: LandingTheme; blocks: LandingBlock[]; background?: LandingBackground | null }

/** Nền trang: ảnh phủ cả trang sau các khối; opacity là độ đậm phần trăm (100 = rõ hẳn, thấp hơn thì nhạt dần vào màu nền chủ đề). */
export interface LandingBackground { imageUrl: string; opacity: number }
export const DEFAULT_BACKGROUND_OPACITY = 100;
/** Các mức độ đậm admin chọn (backend nhận 5..100). */
export const BACKGROUND_OPACITIES: { value: number; label: string }[] = [
  { value: 25, label: "Nhạt" }, { value: 50, label: "Vừa" }, { value: 75, label: "Đậm" }, { value: 100, label: "Rõ hẳn" },
];
/** Nền từ dữ liệu trang (hoặc tin nhắn xem trước); không có ảnh thì không có nền. Độ đậm ép về 5..100. */
export function toBackground(imageUrl: unknown, opacity: unknown): LandingBackground | null {
  if (typeof imageUrl !== 'string' || !imageUrl.trim()) return null;
  const n = typeof opacity === 'number' && Number.isFinite(opacity) ? opacity : DEFAULT_BACKGROUND_OPACITY;
  return { imageUrl: imageUrl.trim(), opacity: Math.min(100, Math.max(5, Math.round(n))) };
}
/** Cuộn khung xem trước tới khối thứ `index` (khối admin đang sửa). */
export const PREVIEW_FOCUS = 'pv-landing-preview-focus';
export interface PreviewFocusMessage { type: typeof PREVIEW_FOCUS; index: number }
export function isPreviewFocus(v: unknown): v is PreviewFocusMessage {
  const m = v as Partial<PreviewFocusMessage> | null;
  return !!m && m.type === PREVIEW_FOCUS && Number.isInteger(m.index);
}
export function isPreviewMessage(v: unknown): v is PreviewMessage {
  const m = v as Partial<PreviewMessage> | null;
  return !!m && m.type === PREVIEW_MESSAGE && typeof m.title === 'string' && isLandingTheme(m.theme) && Array.isArray(m.blocks);
}
