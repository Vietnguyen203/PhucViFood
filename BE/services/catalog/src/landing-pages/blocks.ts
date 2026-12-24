import { isURL } from 'class-validator';
import { SLUG_REGEX } from '@phucvi/shared-library/utils';
import { UPLOAD_URL_RE } from '../uploads/image-files';
import { BANNER_LINK_RE } from '../common/validators';

/**
 * Khối nội dung của landing page (trang chiến dịch: Tết, Noel...). Admin xếp các khối theo thứ tự muốn hiện.
 * Lưu trong cột JSON nên kiểm tra kỹ ở đây: chỉ giữ trường đã biết, cắt khoảng trắng, giới hạn độ dài.
 */
export type LandingBlock =
  /** Đầu trang: tiêu đề lớn, ảnh và một nút. layout 'cover' = ảnh tràn cả khối, chữ đè lên (cần có ảnh); mặc định ảnh cạnh chữ.
   *  layout 'panel' = chữ trên nền màu chủ đề một bên, ảnh một bên (khung chung của landing page).
   *  note: dòng nhỏ dưới nút (vd "Bộ quà từ 150.000₫"). */
  | { type: 'hero'; eyebrow?: string; title: string; text?: string; imageUrl?: string; ctaLabel?: string; ctaUrl?: string; note?: string; layout?: 'split' | 'cover' | 'panel' }
  /** Đoạn kể chuyện, có thể kèm ảnh bên trái hoặc phải. */
  | { type: 'text'; title?: string; text: string; imageUrl?: string; imageSide?: 'left' | 'right' }
  /** Danh mục: admin chọn danh mục có sẵn (theo slug, giữ thứ tự); tên, ảnh, link lấy từ danh mục khi hiển thị.
   *  Mỗi thẻ ghi thêm mô tả ngắn và có thể thay ảnh danh mục bằng ảnh khác (ảnh dọc đẹp hơn ảnh tròn ở trang chủ). */
  | { type: 'categories'; title?: string; text?: string; items: Array<{ categorySlug: string; text?: string; imageUrl?: string }> }
  /** Lưới sản phẩm: chọn từng sản phẩm (theo slug, giữ thứ tự) hoặc lấy theo danh mục. */
  | { type: 'products'; title?: string; text?: string; productSlugs?: string[]; categorySlug?: string; limit?: number }
  /** Các ô dẫn đường (vd theo khoảng giá, theo người nhận). layout 'cards' = thẻ lớn ảnh ở trên, nhãn góc (badge), nút "Xem ngay"; mặc định ô ngang gọn. */
  /**
   * Ô dẫn đường. Kiểu thẻ (cards): ctaLabel là chữ trên nút từng thẻ; moreUrl thêm ô "Xem thêm" cuối hàng (chữ moreLabel).
   * productSlug: sản phẩm bán của thẻ (set quà); cửa sổ chi tiết hiện giá và nút mua của sản phẩm đó.
   * price / originalPrice (VND): giá set quà; lưu trang thì tự tạo hoặc cập nhật combo của trang theo thẻ (xem landing-pages.service).
   */
  | { type: 'links'; title?: string; text?: string; layout?: 'list' | 'cards'; items: Array<{ label: string; text?: string; linkUrl: string; imageUrl?: string; badge?: string; ctaLabel?: string; productSlug?: string; price?: number; originalPrice?: number }>; moreLabel?: string; moreUrl?: string }
  /** Cam kết, lý do chọn (chỉ ghi điều đúng với chính sách thật). */
  | { type: 'features'; title?: string; items: Array<{ title: string; text?: string }> }
  /** Cảm nhận khách hàng (chỉ nhập cảm nhận có thật). rating: số sao khách chấm (1-5, không có thì không hiện sao); product: món khách đã mua. */
  | { type: 'testimonials'; title?: string; items: Array<{ name: string; role?: string; text: string; rating?: number; product?: string }> }
  /** Thư ngỏ: lời chào gửi khách, có tiêu đề nhỏ, lời chào đầu thư và tên ký cuối thư. */
  | { type: 'letter'; eyebrow?: string; title?: string; greeting?: string; text: string; signature?: string }
  /** Quà doanh nghiệp: điểm mạnh khi đặt quà số lượng lớn (chỉ ghi điều có thật), kèm ảnh và nút liên hệ.
   *  Đứng ngay cạnh khối Tặng ai thì trang khách xếp hai khung cạnh nhau. */
  | { type: 'business'; title?: string; text?: string; items: Array<{ label: string; text?: string }>; imageUrl?: string; ctaLabel?: string; ctaUrl?: string }
  /** Tặng ai: danh sách người nhận (ông bà, đồng nghiệp...), kèm ảnh và một nút. */
  | { type: 'audience'; title?: string; text?: string; items: Array<{ label: string; text?: string }>; imageUrl?: string; ctaLabel?: string; ctaUrl?: string }
  /** Đếm ngược tới một thời điểm admin đặt (vd hạn đặt quà kịp giao trước Tết). endsAt: ISO 8601 có múi giờ.
   *  Hết giờ thì trang khách hiện endedText (không có thì ẩn khối). */
  | { type: 'countdown'; eyebrow?: string; title: string; text?: string; endsAt: string; endedText?: string; ctaLabel?: string; ctaUrl?: string }
  /** Lời kêu gọi cuối trang (vd đặt quà doanh nghiệp: gọi hotline, nhắn Zalo). */
  | { type: 'cta'; title: string; text?: string; ctaLabel: string; ctaUrl: string };

export type LandingBlockType = LandingBlock['type'];
export const LANDING_BLOCK_TYPES: readonly LandingBlockType[] = ['hero', 'text', 'letter', 'audience', 'business', 'categories', 'products', 'links', 'features', 'testimonials', 'countdown', 'cta'];
export const MAX_BLOCKS = 30;
export const MAX_PRODUCTS = 24;

/** Số điện thoại để gọi (tel:0868506166). */
const TEL_RE = /^tel:\+?[0-9]{6,15}$/;
/** Nút dẫn tới một khối trên chính trang (#neo theo tiêu đề khối, xem blockAnchors ở FE). */
const ANCHOR_RE = /^#[a-z0-9-]{1,80}$/;
const isLink = (v: string) => v.length <= 300 && (ANCHOR_RE.test(v) || BANNER_LINK_RE.test(v) || TEL_RE.test(v) || isURL(v, { require_protocol: true, protocols: ['http', 'https'] }));
const isImage = (v: string) => v.length <= 500 && (UPLOAD_URL_RE.test(v) || isURL(v, { require_protocol: true, protocols: ['http', 'https'] }));

/** Ngày giờ ISO 8601 có múi giờ (vd 2027-02-06T00:00:00+07:00 hoặc ...Z). */
const ISO_WITH_ZONE_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|([+-])(\d{2}):(\d{2}))$/;
/** Đúng dạng và là ngày có thật (không nhận 31/02, 25 giờ...). */
export function isIsoDateTimeWithZone(v: string): boolean {
  const m = ISO_WITH_ZONE_RE.exec(v);
  if (!m) return false;
  const [y, mo, d, h, mi, sec = '0'] = m.slice(1, 7).map((x) => x ?? '0');
  const offsetMin = m[7] === 'Z' ? 0 : (m[8] === '-' ? -1 : 1) * (Number(m[9]) * 60 + Number(m[10]));
  if (Math.abs(offsetMin) > 14 * 60) return false;
  // Dựng lại giờ địa phương từ thời điểm đã đọc: lệch nghĩa là ngày giờ không có thật.
  const local = new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +sec));
  return local.getUTCFullYear() === +y && local.getUTCMonth() === +mo - 1 && local.getUTCDate() === +d && local.getUTCHours() === +h && local.getUTCMinutes() === +mi && local.getUTCSeconds() === +sec;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Đọc từng trường, gom lỗi theo đường dẫn (vd blocks[2].items[0].label) để admin biết sửa chỗ nào. */
class Reader {
  constructor(private readonly errors: string[]) {}

  str(o: Obj, key: string, path: string, max: number, required: boolean): string | undefined {
    const v = o[key];
    if (v === undefined || v === null || (typeof v === 'string' && v.trim() === '' && !required)) {
      if (required) this.errors.push(`${path}.${key}: bắt buộc`);
      return undefined;
    }
    if (typeof v !== 'string') { this.errors.push(`${path}.${key}: phải là chuỗi`); return undefined; }
    const s = v.trim();
    if (required && !s) { this.errors.push(`${path}.${key}: bắt buộc`); return undefined; }
    if (s.length > max) { this.errors.push(`${path}.${key}: tối đa ${max} ký tự`); return undefined; }
    return s;
  }

  link(o: Obj, key: string, path: string, required: boolean): string | undefined {
    const s = this.str(o, key, path, 300, required);
    if (s !== undefined && !isLink(s)) { this.errors.push(`${path}.${key}: phải là trang trong cửa hàng (bắt đầu bằng /), khối trên trang (#...), link http(s) hoặc tel:số`); return undefined; }
    return s;
  }

  image(o: Obj, key: string, path: string): string | undefined {
    const s = this.str(o, key, path, 500, false);
    if (s !== undefined && !isImage(s)) { this.errors.push(`${path}.${key}: phải là link ảnh http(s) hoặc ảnh đã tải lên`); return undefined; }
    return s;
  }

  list(o: Obj, key: string, path: string, min: number, max: number): Obj[] {
    const v = o[key];
    if (!Array.isArray(v)) { this.errors.push(`${path}.${key}: phải là danh sách`); return []; }
    if (v.length < min || v.length > max) { this.errors.push(`${path}.${key}: cần từ ${min} đến ${max} mục`); return []; }
    return v.map((x, i) => {
      if (!isObj(x)) { this.errors.push(`${path}.${key}[${i}]: dữ liệu không hợp lệ`); return {}; }
      return x;
    });
  }
}

/** Bỏ các trường undefined để JSON lưu gọn. */
const clean = <T extends Obj>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

/** Giá set quà admin nhập (VND, số nguyên); bỏ trống là không có giá. */
const MAX_PRICE = 10_000_000_000;
function money(v: unknown, path: string, errors: string[]): number | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 1000 || v > MAX_PRICE) { errors.push(`${path}: số tiền VND từ 1.000₫`); return undefined; }
  return v;
}

function parseBlock(raw: unknown, path: string, r: Reader, errors: string[]): LandingBlock | null {
  if (!isObj(raw)) { errors.push(`${path}: dữ liệu không hợp lệ`); return null; }
  const before = errors.length;
  let block: LandingBlock | null = null;
  switch (raw.type) {
    case 'hero': {
      const layout = raw.layout;
      if (layout !== undefined && layout !== 'split' && layout !== 'cover' && layout !== 'panel') errors.push(`${path}.layout: chỉ nhận split, cover hoặc panel`);
      const ctaLabel = r.str(raw, 'ctaLabel', path, 40, false);
      const ctaUrl = r.link(raw, 'ctaUrl', path, false);
      if (!!ctaLabel !== !!ctaUrl) errors.push(`${path}: nút cần đủ cả chữ trên nút và đích bấm`);
      block = clean({
        type: 'hero' as const, eyebrow: r.str(raw, 'eyebrow', path, 60, false), title: r.str(raw, 'title', path, 150, true) ?? '',
        text: r.str(raw, 'text', path, 600, false), imageUrl: r.image(raw, 'imageUrl', path), ctaLabel, ctaUrl, note: r.str(raw, 'note', path, 100, false),
        layout: layout === 'cover' ? 'cover' as const : layout === 'panel' ? 'panel' as const : undefined,
      });
      if (layout === 'cover' && !block.imageUrl) errors.push(`${path}: kiểu ảnh tràn cần có ảnh`);
      break;
    }
    case 'letter':
      block = clean({
        type: 'letter' as const, eyebrow: r.str(raw, 'eyebrow', path, 60, false), title: r.str(raw, 'title', path, 150, false),
        greeting: r.str(raw, 'greeting', path, 120, false), text: r.str(raw, 'text', path, 3000, true) ?? '', signature: r.str(raw, 'signature', path, 120, false),
      });
      break;
    case 'audience': case 'business': {
      const ctaLabel = r.str(raw, 'ctaLabel', path, 40, false);
      const ctaUrl = r.link(raw, 'ctaUrl', path, false);
      if (!!ctaLabel !== !!ctaUrl) errors.push(`${path}: nút cần đủ cả chữ trên nút và đích bấm`);
      block = clean({
        type: raw.type === 'business' ? 'business' as const : 'audience' as const, title: r.str(raw, 'title', path, 150, false), text: r.str(raw, 'text', path, 600, false),
        items: r.list(raw, 'items', path, 1, 8).map((it, i) => {
          const p = `${path}.items[${i}]`;
          return clean({ label: r.str(it, 'label', p, 60, true) ?? '', text: r.str(it, 'text', p, 200, false) });
        }),
        imageUrl: r.image(raw, 'imageUrl', path), ctaLabel, ctaUrl,
      });
      break;
    }
    case 'text': {
      const side = raw.imageSide;
      if (side !== undefined && side !== 'left' && side !== 'right') errors.push(`${path}.imageSide: chỉ nhận left hoặc right`);
      block = clean({
        type: 'text' as const, title: r.str(raw, 'title', path, 150, false), text: r.str(raw, 'text', path, 3000, false) ?? '',
        imageUrl: r.image(raw, 'imageUrl', path), imageSide: side === 'left' ? 'left' as const : side === 'right' ? 'right' as const : undefined,
      });
      break;
    }
    case 'categories': {
      const seen = new Set<string>();
      block = clean({
        type: 'categories' as const, title: r.str(raw, 'title', path, 150, false), text: r.str(raw, 'text', path, 600, false),
        // Khối danh mục không bắt buộc có thẻ: để trống thì trang khách không hiện khối.
        items: r.list(raw, 'items', path, 0, 8).map((it, i) => {
          const p = `${path}.items[${i}]`;
          let categorySlug = r.str(it, 'categorySlug', p, 100, true)?.toLowerCase();
          if (categorySlug !== undefined && !SLUG_REGEX.test(categorySlug)) { errors.push(`${p}.categorySlug: slug danh mục không hợp lệ`); categorySlug = undefined; }
          else if (categorySlug !== undefined && seen.has(categorySlug)) errors.push(`${p}.categorySlug: danh mục bị chọn trùng`);
          if (categorySlug) seen.add(categorySlug);
          return clean({ categorySlug: categorySlug ?? '', text: r.str(it, 'text', p, 200, false), imageUrl: r.image(it, 'imageUrl', p) });
        }),
      });
      break;
    }
    case 'products': {
      let productSlugs: string[] | undefined;
      if (raw.productSlugs !== undefined) {
        const v = raw.productSlugs;
        if (!Array.isArray(v) || v.length > MAX_PRODUCTS || v.some((s) => typeof s !== 'string' || s.length > 100 || !SLUG_REGEX.test(s.trim().toLowerCase()))) {
          errors.push(`${path}.productSlugs: danh sách tối đa ${MAX_PRODUCTS} slug sản phẩm hợp lệ`);
        } else {
          productSlugs = [...new Set(v.map((s: string) => s.trim().toLowerCase()))];
        }
      }
      let categorySlug = r.str(raw, 'categorySlug', path, 100, false)?.toLowerCase();
      if (categorySlug !== undefined && !SLUG_REGEX.test(categorySlug)) { errors.push(`${path}.categorySlug: slug danh mục không hợp lệ`); categorySlug = undefined; }
      // Không chọn sản phẩm hay danh mục nào cũng lưu được: trang khách không hiện khối (khối trống coi như không có).
      let limit: number | undefined;
      if (raw.limit !== undefined) {
        if (!Number.isInteger(raw.limit) || (raw.limit as number) < 1 || (raw.limit as number) > MAX_PRODUCTS) errors.push(`${path}.limit: từ 1 đến ${MAX_PRODUCTS}`);
        else limit = raw.limit as number;
      }
      block = clean({
        type: 'products' as const, title: r.str(raw, 'title', path, 150, false), text: r.str(raw, 'text', path, 600, false),
        productSlugs: productSlugs?.length ? productSlugs : undefined, categorySlug, limit,
      });
      break;
    }
    case 'links': {
      const layout = raw.layout;
      if (layout !== undefined && layout !== 'list' && layout !== 'cards') errors.push(`${path}.layout: chỉ nhận list hoặc cards`);
      block = clean({
        type: 'links' as const, title: r.str(raw, 'title', path, 150, false), text: r.str(raw, 'text', path, 600, false),
        layout: layout === 'cards' ? 'cards' as const : undefined,
        items: r.list(raw, 'items', path, 1, 8).map((it, i) => {
          const p = `${path}.items[${i}]`;
          let productSlug = r.str(it, 'productSlug', p, 200, false)?.toLowerCase();
          if (productSlug !== undefined && !SLUG_REGEX.test(productSlug)) { errors.push(`${p}.productSlug: slug sản phẩm không hợp lệ`); productSlug = undefined; }
          const price = money(it.price, `${p}.price`, errors);
          const originalPrice = money(it.originalPrice, `${p}.originalPrice`, errors);
          if (originalPrice !== undefined && (price === undefined || originalPrice < price)) errors.push(`${p}.originalPrice: giá trước giảm phải từ giá bán trở lên`);
          return clean({
            label: r.str(it, 'label', p, 60, true) ?? '', text: r.str(it, 'text', p, 200, false), linkUrl: r.link(it, 'linkUrl', p, true) ?? '',
            imageUrl: r.image(it, 'imageUrl', p), badge: r.str(it, 'badge', p, 24, false), ctaLabel: r.str(it, 'ctaLabel', p, 24, false), productSlug, price, originalPrice,
          });
        }),
        moreLabel: r.str(raw, 'moreLabel', path, 60, false), moreUrl: r.link(raw, 'moreUrl', path, false),
      });
      break;
    }
    case 'features':
      block = clean({
        type: 'features' as const, title: r.str(raw, 'title', path, 150, false),
        items: r.list(raw, 'items', path, 1, 8).map((it, i) => {
          const p = `${path}.items[${i}]`;
          return clean({ title: r.str(it, 'title', p, 80, true) ?? '', text: r.str(it, 'text', p, 300, false) });
        }),
      });
      break;
    case 'testimonials':
      block = clean({
        type: 'testimonials' as const, title: r.str(raw, 'title', path, 150, false),
        items: r.list(raw, 'items', path, 1, 12).map((it, i) => {
          const p = `${path}.items[${i}]`;
          let rating: number | undefined;
          if (it.rating !== undefined && it.rating !== null) {
            if (!Number.isInteger(it.rating) || (it.rating as number) < 1 || (it.rating as number) > 5) errors.push(`${p}.rating: từ 1 đến 5 sao`);
            else rating = it.rating as number;
          }
          return clean({ name: r.str(it, 'name', p, 60, true) ?? '', role: r.str(it, 'role', p, 80, false), text: r.str(it, 'text', p, 600, true) ?? '', rating, product: r.str(it, 'product', p, 80, false) });
        }),
      });
      break;
    case 'countdown': {
      const ctaLabel = r.str(raw, 'ctaLabel', path, 40, false);
      const ctaUrl = r.link(raw, 'ctaUrl', path, false);
      if (!!ctaLabel !== !!ctaUrl) errors.push(`${path}: nút cần đủ cả chữ trên nút và đích bấm`);
      const endsAt = r.str(raw, 'endsAt', path, 40, true);
      if (endsAt !== undefined && !isIsoDateTimeWithZone(endsAt)) errors.push(`${path}.endsAt: phải là ngày giờ hợp lệ có múi giờ (vd 2027-02-06T00:00:00+07:00)`);
      block = clean({
        type: 'countdown' as const, eyebrow: r.str(raw, 'eyebrow', path, 60, false), title: r.str(raw, 'title', path, 150, true) ?? '',
        text: r.str(raw, 'text', path, 600, false), endsAt: endsAt ?? '', endedText: r.str(raw, 'endedText', path, 300, false), ctaLabel, ctaUrl,
      });
      break;
    }
    case 'cta':
      block = clean({
        type: 'cta' as const, title: r.str(raw, 'title', path, 150, true) ?? '', text: r.str(raw, 'text', path, 600, false),
        ctaLabel: r.str(raw, 'ctaLabel', path, 40, true) ?? '', ctaUrl: r.link(raw, 'ctaUrl', path, true) ?? '',
      });
      break;
    default:
      errors.push(`${path}.type: phải thuộc ${LANDING_BLOCK_TYPES.join(', ')}`);
  }
  return errors.length === before ? block : null;
}

/** Kiểm tra và chuẩn hóa danh sách khối. Có lỗi thì trả danh sách lỗi (không lưu gì). */
export function parseLandingBlocks(input: unknown): { ok: true; blocks: LandingBlock[] } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  if (!Array.isArray(input)) return { ok: false, errors: ['blocks: phải là danh sách khối'] };
  if (input.length > MAX_BLOCKS) return { ok: false, errors: [`blocks: tối đa ${MAX_BLOCKS} khối`] };
  const r = new Reader(errors);
  const blocks = input.map((b, i) => parseBlock(b, `blocks[${i}]`, r, errors));
  return errors.length ? { ok: false, errors } : { ok: true, blocks: blocks as LandingBlock[] };
}
