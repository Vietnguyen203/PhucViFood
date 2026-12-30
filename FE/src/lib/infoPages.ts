// Các trang thông tin /info/{slug} (Giới thiệu, Liên hệ, chính sách...): admin sửa ở /admin/info-pages (API /site-contents/info-pages).
// Admin chưa lưu thì dùng nội dung mặc định dưới đây (giữ nguyên nội dung cũ viết cứng trong code).
import { api } from './api';
import { splitMarks } from './inlineMarks';
import { ABOUT_INTRO } from './brandStory';
import { SHIPPING_ESTIMATE } from './cart';
import { formatVnd } from './money';
import { plainDescription } from './productDescription';
import { cleanDescription } from './seo';

export const INFO_PAGES = [
  { slug: 'about', label: 'Giới thiệu' },
  { slug: 'contact', label: 'Liên hệ' },
  { slug: 'shipping', label: 'Chính sách giao hàng' },
  { slug: 'returns', label: 'Chính sách đổi trả' },
  { slug: 'payment', label: 'Hướng dẫn thanh toán' },
  { slug: 'privacy', label: 'Chính sách bảo mật' },
] as const;
export type InfoSlug = (typeof INFO_PAGES)[number]['slug'];
export const isInfoSlug = (s: string): s is InfoSlug => INFO_PAGES.some((p) => p.slug === s);

export interface InfoContent { title: string; body: string }
export const INFO_BODY_MAX = 20000;

export const DEFAULT_INFO_PAGES: Record<InfoSlug, InfoContent> = {
  about: {
    title: 'Giới thiệu Phúc Vị Foods',
    body: `${ABOUT_INTRO}

## Cam kết
- Sản phẩm được chọn lọc, ghi rõ quy cách và giá bán minh bạch.
- Đóng gói kỹ, giao đúng sản phẩm bạn đặt.
- Hỗ trợ khách hàng qua điện thoại và email.

## Chương trình cộng tác viên
Bạn có thể chia sẻ sản phẩm Phúc Vị và nhận hoa hồng khi khách mua qua link của bạn. [Tìm hiểu chương trình CTV](/affiliate).`,
  },
  contact: {
    title: 'Liên hệ',
    body: `Cần hỗ trợ về đơn hàng, sản phẩm hoặc hợp tác? Liên hệ Phúc Vị theo các cách sau.

- **Địa chỉ:** Khu đồ thị The Manor Central Park, Xã Thanh Liệt, Huyện Thanh Trì, TP Hà Nội, Hanoi, Vietnam, Hanoi, Vietnam, Hanoi, Vietnam
- **Điện thoại:** [0868 506 166](tel:0868506166)
- **Email:** [hwingroup.hn@gmail.com](mailto:hwingroup.hn@gmail.com)

Khi hỏi về đơn hàng, vui lòng cung cấp mã đơn và số điện thoại đặt hàng để chúng tôi hỗ trợ nhanh hơn. Bạn cũng có thể tự xem đơn ở [tài khoản của bạn](/account).`,
  },
  shipping: {
    title: 'Chính sách giao hàng',
    body: `## Phí giao hàng
Đồng giá ${formatVnd(SHIPPING_ESTIMATE.flatFee)} cho mỗi đơn. Đơn có tổng tiền sản phẩm từ ${formatVnd(SHIPPING_ESTIMATE.freeThreshold)} được miễn phí giao hàng. Phí chính thức được chốt khi bạn đặt hàng và giữ nguyên cho đơn đó.

## Theo dõi đơn hàng
Sau khi đặt hàng, bạn nhận mã đơn. Đăng nhập và xem đơn ở [tài khoản của bạn](/account) để theo dõi trạng thái: đã đặt, đã xác nhận, đang giao, đã giao.

## Lưu ý
- Vui lòng nhập đúng địa chỉ và số điện thoại để nhân viên giao hàng liên hệ.
- Đơn ở trạng thái đã đặt hoặc đã xác nhận có thể tự hủy ở trang chi tiết đơn trong tài khoản; đơn đang giao thì vui lòng liên hệ hỗ trợ.`,
  },
  returns: {
    title: 'Chính sách đổi trả',
    body: `Phúc Vị hỗ trợ xử lý khi sản phẩm bị hư hỏng, giao sai hoặc không đúng mô tả. Vui lòng liên hệ sớm sau khi nhận hàng, kèm mã đơn và hình ảnh sản phẩm.

## Trường hợp được hỗ trợ
- Sản phẩm bị vỡ, hỏng hoặc có dấu hiệu bất thường khi nhận.
- Giao sai sản phẩm hoặc thiếu số lượng so với đơn đặt.

## Hoàn tiền
Đơn được duyệt hoàn trả sẽ được hoàn tiền theo hình thức bạn đã thanh toán. Với thực phẩm, chúng tôi không nhận đổi trả khi sản phẩm đã mở và sử dụng mà không có lỗi từ phía cửa hàng.

Liên hệ hỗ trợ tại trang [Liên hệ](/info/contact).`,
  },
  privacy: {
    title: 'Chính sách bảo mật',
    body: `## Thông tin chúng tôi thu thập
- Khi bạn đặt hàng: họ tên, số điện thoại, địa chỉ nhận hàng, email (nếu có) và ghi chú đơn.
- Khi bạn tạo tài khoản: thông tin đăng nhập và lịch sử đơn hàng.

## Mục đích sử dụng
- Xử lý, giao đơn và hỗ trợ bạn khi cần.
- Gửi thông báo về đơn hàng.

## Cookie và công cụ đo lường
Khi bạn bấm **Đồng ý** ở khung cookie, website dùng Google Analytics và Facebook Pixel để đo lượt truy cập và hiệu quả quảng cáo. Với đơn hàng đặt sau khi bạn đồng ý, số điện thoại và email được mã hóa một chiều (SHA-256) trước khi gửi cho Facebook để đo hiệu quả quảng cáo. Nếu bạn bấm **Từ chối**, các công cụ này không được tải và khung cookie sẽ hỏi lại ở lần truy cập sau.

Đã đồng ý mà muốn rút lại, bạn xóa dữ liệu trang web (cookie và bộ nhớ trang) của phucvi.hwingroup.com trong trình duyệt; khung cookie sẽ hiện lại ở lần truy cập sau.

## Liên hệ
Muốn xem, sửa hoặc xóa thông tin của mình, vui lòng [liên hệ với chúng tôi](/info/contact).`,
  },
  payment: {
    title: 'Hướng dẫn thanh toán',
    body: `## Thanh toán khi nhận hàng (COD)
Bạn trả tiền mặt cho nhân viên giao hàng khi nhận sản phẩm.

## Chuyển khoản ngân hàng
1. Chọn "Chuyển khoản" ở bước thanh toán và đặt hàng.
2. Trang đơn hàng hiển thị ngân hàng, số tài khoản, chủ tài khoản và nội dung chuyển khoản.
3. Chuyển đúng số tiền và đúng nội dung chuyển khoản.

## Thanh toán online qua VNPay
1. Chọn "Thanh toán online qua VNPay" ở bước thanh toán và đặt hàng.
2. Bạn được chuyển sang cổng VNPay để trả bằng thẻ ATM nội địa, thẻ quốc tế hoặc quét mã QR qua ứng dụng ngân hàng.
3. Thanh toán xong, bạn được đưa về Phúc Vị và đơn hàng tự cập nhật là đã thanh toán.

Chưa thanh toán xong hoặc thoát giữa chừng thì vào [đơn hàng của bạn](/account), mở đơn và bấm "Thanh toán qua VNPay" để thanh toán lại, trước khi đơn hết hạn.

Đơn chuyển khoản và đơn VNPay được giữ hàng trong một thời hạn nhất định (hiện tại 24 giờ). Quá hạn mà chưa nhận được tiền, đơn tự hủy và hàng được trả về kho. Xem hạn thanh toán ở [đơn hàng của bạn](/account).`,
  },
};

// ───────── Định dạng chữ đơn giản của thân trang ─────────

/** Một đoạn chữ trong dòng: chữ thường, chữ đậm, hoặc link. */
export type Inline =
  | { type: 'text'; text: string }
  | { type: 'bold'; text: string }
  | { type: 'italic'; text: string }
  | { type: 'underline'; text: string }
  | { type: 'link'; text: string; href: string };
export type RichBlock =
  /** sub: tiêu đề phụ ("### "), nhỏ hơn một cấp so với tiêu đề "## ". */
  | { type: 'heading'; content: Inline[]; sub?: true }
  | { type: 'paragraph'; lines: Inline[][] }
  | { type: 'list'; ordered: boolean; items: Inline[][] }
  /** Ảnh xen giữa các đoạn (kiểu bài báo); caption rỗng thì không có chú thích. */
  | { type: 'image'; src: string; caption: string };

/** Link cho phép: trang trong web (/...), http(s), điện thoại, email. Không nhận javascript: hay link lạ. */
export function safeHref(href: string): string | null {
  const h = href.trim();
  if (/^\/(?!\/)/.test(h)) return h;
  if (/^https?:\/\/[^\s]+$/i.test(h)) return h;
  if (/^tel:\+?[0-9 .-]{3,20}$/i.test(h)) return h.replace(/\s/g, '');
  if (/^mailto:[^\s@]+@[^\s@]+$/i.test(h)) return h;
  return null;
}

/** Đường dẫn ảnh cho phép: ảnh trong web (/...) hoặc http(s). Không nhận data:, javascript: hay link lạ. */
export function safeImageSrc(src: string): string | null {
  const s = src.trim();
  if (/^\/(?!\/)\S+$/.test(s)) return s;
  if (/^https?:\/\/\S+$/i.test(s)) return s;
  return null;
}

/** Dòng ảnh: ![chú thích](đường dẫn) đứng riêng một dòng. */
const IMAGE_LINE = /^!\[([^\]]*)\]\(([^)\s]+)\)$/;

/** Dòng ảnh để chèn vào nội dung; bỏ ký tự làm hỏng cú pháp trong chú thích. */
export function imageMarkdown(src: string, caption = ''): string {
  return `![${caption.replace(/[\[\]\n\r]/g, ' ').trim()}](${src.trim()})`;
}

/**
 * Chèn một khối (vd dòng ảnh) vào chỗ con trỏ, tự thêm dòng trống trước và sau để khối đứng riêng giữa hai đoạn.
 * Trả nội dung mới và vị trí con trỏ ngay sau khối.
 */
export function insertBlock(text: string, start: number, end: number, block: string): { text: string; cursor: number } {
  const before = text.slice(0, start).replace(/[ \t]+$/, '');
  const after = text.slice(end).replace(/^[ \t]+/, '');
  const lead = before === '' ? '' : before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const trail = after === '' ? '' : after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
  const head = before + lead + block;
  return { text: head + trail + after, cursor: head.length };
}

/** Tách [chữ](link), **đậm**, *nghiêng*, __gạch chân__ trong một dòng; link không an toàn thì giữ lại chữ, bỏ link. */
export function parseInline(line: string): Inline[] {
  const out: Inline[] = [];
  const pushText = (text: string) => {
    for (const p of splitMarks(text)) out.push(p.mark ? { type: p.mark, text: p.text } : { type: 'text', text: p.text });
  };
  const re = /\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  for (let m = re.exec(line); m; m = re.exec(line)) {
    if (m.index > last) pushText(line.slice(last, m.index));
    const href = safeHref(m[2]);
    out.push(href ? { type: 'link', text: m[1], href } : { type: 'text', text: m[1] });
    last = m.index + m[0].length;
  }
  if (last < line.length) pushText(line.slice(last));
  return out;
}

/**
 * Đọc thân trang: "![chú thích](link ảnh)" một dòng riêng là ảnh, "## " tiêu đề nhỏ, "### " tiêu đề phụ (nhỏ hơn một cấp), "- " (hoặc "* ") gạch đầu dòng, "1. " danh sách số, còn lại là đoạn văn
 * (các dòng liền nhau cùng một đoạn, xuống dòng giữ nguyên; dòng trống tách đoạn).
 */
export function parseRichText(body: string): RichBlock[] {
  const blocks: RichBlock[] = [];
  let para: Inline[][] | null = null;
  let list: { ordered: boolean; items: Inline[][] } | null = null;
  const flush = () => {
    if (para) blocks.push({ type: 'paragraph', lines: para });
    if (list) blocks.push({ type: 'list', ...list });
    para = null; list = null;
  };
  for (const raw of body.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    const image = IMAGE_LINE.exec(line);
    const imageSrc = image ? safeImageSrc(image[2]) : null;
    if (image && imageSrc) { flush(); blocks.push({ type: 'image', src: imageSrc, caption: image[1].trim() }); continue; }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    const bullet = /^[-*•]\s+(.*)$/.exec(line);
    const numbered = /^\d+[.)]\s+(.*)$/.exec(line);
    if (heading) { flush(); blocks.push({ type: 'heading', content: parseInline(heading[2]), ...(heading[1].length === 3 ? { sub: true as const } : {}) }); continue; }
    if (bullet || numbered) {
      const ordered = !!numbered;
      if (!list || list.ordered !== ordered) { flush(); list = { ordered, items: [] }; }
      list.items.push(parseInline((bullet ?? numbered)![1]));
      continue;
    }
    if (list) flush();
    (para ??= []).push(parseInline(line));
  }
  flush();
  return blocks;
}

type PublicInfo = ({ configured: true } & InfoContent) | { configured: false };

/** Nội dung trang cho khách: admin chưa lưu thì dùng mặc định. */
/** Mô tả cho thẻ meta: chữ trơn của nội dung (bỏ ##, **, gạch đầu dòng, cú pháp link), khoảng 160 ký tự. Giữ giống infoDescription ở BE (catalog/src/seo/share.ts). */
export const infoDescription = (body: string): string => cleanDescription(plainDescription(body).replace(/\[([^\]]+)\]\([^)]*\)/g, '$1'));

export async function fetchInfoPage(slug: InfoSlug, signal?: AbortSignal): Promise<InfoContent> {
  const data = (await api<PublicInfo>(`/public/site-contents/info-pages/${slug}`, { signal })).data;
  return data.configured ? { title: data.title, body: data.body } : DEFAULT_INFO_PAGES[slug];
}
