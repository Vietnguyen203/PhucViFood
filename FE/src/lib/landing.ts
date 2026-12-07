import { api } from './api';
import type { Product } from './types';

/**
 * Landing page (trang chiến dịch: Tết, Noel, quà doanh nghiệp...) admin ghép từ các khối, hiện ở /landing/<slug>.
 * Khuôn khối giống backend (catalog/src/landing-pages/blocks.ts); backend kiểm tra lại khi lưu.
 */
export type LandingBlock =
  | { type: 'hero'; eyebrow?: string; title: string; text?: string; imageUrl?: string; ctaLabel?: string; ctaUrl?: string; /** cover: ảnh tràn, chữ đè lên ảnh (cần ảnh); mặc định chữ một bên, ảnh một bên. */ layout?: 'split' | 'cover' }
  | { type: 'text'; title?: string; text: string; imageUrl?: string; imageSide?: 'left' | 'right' }
  | { type: 'letter'; eyebrow?: string; title?: string; greeting?: string; text: string; signature?: string }
  | { type: 'audience'; title?: string; text?: string; items: Array<{ label: string; text?: string }>; imageUrl?: string; ctaLabel?: string; ctaUrl?: string }
  | { type: 'products'; title?: string; text?: string; productSlugs?: string[]; categorySlug?: string; limit?: number }
  | { type: 'links'; title?: string; text?: string; items: LandingLinkItem[] }
  | { type: 'features'; title?: string; items: Array<{ title: string; text?: string }> }
  | { type: 'testimonials'; title?: string; items: Array<{ name: string; role?: string; text: string }> }
  | { type: 'cta'; title: string; text?: string; ctaLabel: string; ctaUrl: string };

export interface LandingLinkItem { label: string; text?: string; linkUrl: string; imageUrl?: string }
export type LandingBlockType = LandingBlock['type'];

/** Khối như khách nhận: khối sản phẩm kèm sẵn sản phẩm đang bán (backend lọc). */
export type ResolvedBlock = Exclude<LandingBlock, { type: 'products' }> | (Extract<LandingBlock, { type: 'products' }> & { products: Product[] });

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
  publishedAt: string | null;
  updatedAt: string;
  blocks: ResolvedBlock[];
}

export async function fetchLandingPage(slug: string, signal?: AbortSignal): Promise<PublicLandingPage> {
  return (await api<PublicLandingPage>(`/public/landing-pages/${encodeURIComponent(slug)}`, { signal })).data;
}

export type LandingTarget = { kind: 'internal'; to: string } | { kind: 'external'; href: string } | { kind: 'tel'; href: string } | { kind: 'none' };

/** Đích bấm: trang trong cửa hàng (một dấu / đầu), link ngoài http(s) (mở tab mới), số điện thoại (tel:), còn lại coi như không bấm được. */
export function landingTarget(url: string | null | undefined): LandingTarget {
  const v = (url ?? '').trim();
  if (/^\/(?!\/)/.test(v)) return { kind: 'internal', to: v };
  if (/^https?:\/\/[^\s]+$/i.test(v)) return { kind: 'external', href: v };
  if (/^tel:\+?[0-9]{6,15}$/.test(v)) return { kind: 'tel', href: v };
  return { kind: 'none' };
}

/** Văn bản admin gõ: đoạn cách nhau bằng dòng trống. */
export function paragraphs(text: string | undefined): string[] {
  return (text ?? '').replace(/\r\n?/g, '\n').split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);
}

/** Tên hiển thị và mô tả của từng loại khối (cho trang admin). */
export const BLOCK_INFO: Record<LandingBlockType, { label: string; hint: string }> = {
  hero: { label: 'Đầu trang', hint: 'Tiêu đề lớn, ảnh và một nút chính.' },
  text: { label: 'Đoạn giới thiệu', hint: 'Câu chuyện, ý nghĩa bộ quà; có thể kèm ảnh.' },
  letter: { label: 'Thư ngỏ', hint: 'Lời ngỏ gửi khách theo dịp: lời chào, nội dung, chữ ký.' },
  audience: { label: 'Tặng ai', hint: 'Gợi ý người nhận phù hợp (ông bà, đối tác...), có thể kèm ảnh và nút.' },
  products: { label: 'Sản phẩm', hint: 'Chọn từng sản phẩm hoặc lấy theo danh mục.' },
  links: { label: 'Ô dẫn đường', hint: 'Vd chọn theo khoảng giá, theo người nhận.' },
  features: { label: 'Cam kết', hint: 'Chỉ ghi điều đúng với chính sách thật của cửa hàng.' },
  testimonials: { label: 'Cảm nhận khách hàng', hint: 'Chỉ nhập cảm nhận có thật, có sự đồng ý của khách.' },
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
    case 'products': return { type, productSlugs: [] };
    case 'links': return { type, items: [{ label: '', linkUrl: '' }] };
    case 'features': return { type, items: [{ title: '' }] };
    case 'testimonials': return { type, items: [{ name: '', text: '' }] };
    case 'cta': return { type, title: '', ctaLabel: '', ctaUrl: '' };
  }
}

/** Đổi chỗ phần tử i lên (-1) hoặc xuống (+1); ra ngoài danh sách thì giữ nguyên. */
export function moveItem<T>(list: readonly T[], i: number, dir: -1 | 1): T[] {
  const j = i + dir;
  if (i < 0 || i >= list.length || j < 0 || j >= list.length) return [...list];
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** Tên trường dễ đọc cho admin. */
const FIELD_LABELS: Record<string, string> = {
  eyebrow: 'Nhãn nhỏ', title: 'Tiêu đề', text: 'Nội dung', imageUrl: 'Ảnh', imageSide: 'Vị trí ảnh', ctaLabel: 'Chữ trên nút', ctaUrl: 'Đích bấm của nút',
  productSlugs: 'Sản phẩm', categorySlug: 'Danh mục', limit: 'Số sản phẩm', items: 'Danh sách', label: 'Tên ô', linkUrl: 'Đích bấm', name: 'Tên khách', role: 'Mô tả khách', type: 'Loại khối',
  layout: 'Kiểu đầu trang', greeting: 'Lời chào', signature: 'Chữ ký',
};

/** "items[1].label: bắt buộc" thành "Mục 2 · Tên ô: bắt buộc". */
function humanize(rest: string): string {
  const m = /^(?:items\[(\d+)\]\.)?([A-Za-z]+)\s*:\s*(.*)$/.exec(rest);
  if (!m) return rest.replace(/^:\s*/, '');
  const field = FIELD_LABELS[m[2]] ?? m[2];
  return `${m[1] !== undefined ? `Mục ${Number(m[1]) + 1} · ` : ''}${field}: ${m[3]}`;
}

/** Lỗi backend trả cho trường blocks ("blocks[2].items[0].label: bắt buộc") chia theo khối để hiện ngay dưới khối đó. */
export function groupBlockErrors(messages: readonly string[]): { general: string[]; byBlock: Record<number, string[]> } {
  const general: string[] = [];
  const byBlock: Record<number, string[]> = {};
  for (const m of messages) {
    const hit = /^blocks\[(\d+)\]\.?/.exec(m);
    if (!hit) { general.push(m.replace(/^blocks:\s*/, '')); continue; }
    (byBlock[Number(hit[1])] ??= []).push(humanize(m.slice(hit[0].length).trim()));
  }
  return { general, byBlock };
}

/** Dữ liệu tạo bản sao của một trang: cùng khối và ảnh chia sẻ, tên thêm "(bản sao)", đường dẫn tự sinh từ tên mới, luôn là bản nháp. */
export function duplicateBody(p: { title: string; theme: LandingTheme; seoDescription: string | null; coverImageUrl: string | null; blocks: LandingBlock[] }) {
  const suffix = ' (bản sao)';
  return {
    title: `${p.title.slice(0, 200 - suffix.length)}${suffix}`, theme: p.theme,
    seoDescription: p.seoDescription ?? '', coverImageUrl: p.coverImageUrl ?? '', blocks: p.blocks, isPublished: false,
  };
}

/** Khối sản phẩm lấy theo danh mục mà không đặt số lượng thì hiện chừng này (giống backend). */
export const DEFAULT_CATEGORY_LIMIT = 8;

export interface ProductSource {
  /** Sản phẩm đang bán theo slug; không có hoặc đã ẩn thì null. */
  bySlug: (slug: string) => Promise<Product | null>;
  /** Sản phẩm mới nhất của danh mục (theo slug danh mục). */
  byCategory: (categorySlug: string, limit: number) => Promise<Product[]>;
}

/**
 * Gắn sản phẩm vào khối sản phẩm ở phía giao diện (cho khung xem trước khi chưa lưu), cùng quy tắc với backend:
 * sản phẩm chọn tay giữ thứ tự, bỏ sản phẩm không còn bán; không chọn thì lấy theo danh mục.
 */
export async function resolveBlocks(blocks: readonly LandingBlock[], src: ProductSource): Promise<ResolvedBlock[]> {
  return Promise.all(blocks.map(async (b): Promise<ResolvedBlock> => {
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
export interface PreviewMessage { type: typeof PREVIEW_MESSAGE; title: string; theme: LandingTheme; blocks: LandingBlock[] }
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
