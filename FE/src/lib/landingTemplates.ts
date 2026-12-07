import { SHIPPING_ESTIMATE } from './cart';
import type { LandingBlock } from './landing';
import { formatVnd } from './money';
import { PRICE_RANGES } from './priceRange';
import { HOTLINE } from './siteLinks';

/**
 * Mẫu dựng sẵn khi tạo landing page: xếp sẵn khối và gợi ý chữ để admin sửa lại.
 * Chỉ điền điều có thật: cam kết lấy đúng chính sách đang có (giống dải cam kết trang chủ), hotline thật, khoảng giá có sẵn ở trang tìm kiếm.
 * Không điền sẵn cảm nhận khách hàng, ảnh hay sản phẩm: admin tự chọn (khối sản phẩm để trống, lưu sẽ nhắc chọn).
 */
/** Đoạn chữ mẫu bắt đầu bằng cụm này: chưa sửa thì không cho bật hiển thị. */
export const PLACEHOLDER_MARK = 'Sửa đoạn này:';

/** Còn đoạn chữ mẫu chưa sửa ở khối nào (trả số thứ tự khối, đếm từ 0). */
export function placeholderBlocks(blocks: readonly LandingBlock[]): number[] {
  return blocks.flatMap((b, i) => (JSON.stringify(b).includes(PLACEHOLDER_MARK) ? [i] : []));
}

export interface LandingTemplate { key: string; label: string; description: string; title: string; seoDescription: string; blocks: LandingBlock[] }

/** Cam kết đúng chính sách hiện tại (xem /info/shipping, /info/payment, /info/returns). */
const POLICY_FEATURES: LandingBlock = {
  type: 'features', title: 'Mua sắm yên tâm cùng Phúc Vị',
  items: [
    { title: 'Miễn phí giao hàng', text: `Cho đơn từ ${formatVnd(SHIPPING_ESTIMATE.freeThreshold)}.` },
    { title: 'Thanh toán khi nhận', text: 'Trả tiền mặt lúc nhận hàng.' },
    { title: 'Hỗ trợ đổi trả', text: 'Khi hàng hư hỏng hoặc giao sai.' },
    { title: `Hotline ${HOTLINE.display}`, text: 'Tư vấn và đặt hàng.' },
  ],
};

/** Ô chọn quà theo ngân sách: dẫn tới trang tìm kiếm đã lọc sẵn khoảng giá. */
const PRICE_LINKS = (title: string): LandingBlock => ({
  type: 'links', title, text: 'Bấm vào khoảng giá để xem các sản phẩm phù hợp.',
  items: PRICE_RANGES.map((r) => ({ label: r.label, linkUrl: `/search?gia=${r.key}` })),
});

const CALL_CTA = (title: string, text: string): LandingBlock => ({ type: 'cta', title, text, ctaLabel: `Gọi ${HOTLINE.display}`, ctaUrl: HOTLINE.tel });

export const LANDING_TEMPLATES: LandingTemplate[] = [
  {
    key: 'tet', label: 'Quà Tết', description: 'Đầu trang, câu chuyện, sản phẩm, chọn theo ngân sách, cam kết, gọi đặt quà.',
    title: 'Quà Tết', seoDescription: 'Quà Tết từ Phúc Vị Foods: đặc sản Việt tuyển chọn, giao tận nơi.',
    blocks: [
      { type: 'hero', eyebrow: 'Quà Tết', title: 'Quà Tết đậm vị Việt, trao trọn yêu thương', text: `${PLACEHOLDER_MARK} giới thiệu ngắn về bộ quà Tết năm nay.`, ctaLabel: 'Xem quà Tết', ctaUrl: '/search' },
      { type: 'text', title: 'Ý nghĩa món quà', text: `${PLACEHOLDER_MARK} câu chuyện, ý nghĩa của bộ quà, đối tượng nên tặng.`, imageSide: 'right' },
      { type: 'products', title: 'Gợi ý quà Tết', productSlugs: [] },
      PRICE_LINKS('Chọn quà theo ngân sách'),
      POLICY_FEATURES,
      CALL_CTA('Cần đặt nhiều phần quà?', 'Gọi hotline để được tư vấn chọn quà và báo giá.'),
    ],
  },
  {
    key: 'valentine', label: 'Valentine 14/2', description: 'Đầu trang, lời nhắn, sản phẩm, chọn theo ngân sách, cam kết, gọi đặt quà.',
    title: 'Quà Valentine', seoDescription: 'Quà Valentine 14/2 từ Phúc Vị Foods: món ngon trao người thương.',
    blocks: [
      { type: 'hero', eyebrow: 'Valentine 14/2', title: 'Trao vị ngon, gửi yêu thương', text: `${PLACEHOLDER_MARK} giới thiệu ngắn về quà Valentine năm nay.`, ctaLabel: 'Xem quà Valentine', ctaUrl: '/search' },
      { type: 'text', title: 'Món quà cho người thương', text: `${PLACEHOLDER_MARK} gợi ý cách chọn quà, lời chúc kèm theo.`, imageSide: 'left' },
      { type: 'products', title: 'Gợi ý quà Valentine', productSlugs: [] },
      PRICE_LINKS('Chọn quà theo ngân sách'),
      POLICY_FEATURES,
      CALL_CTA('Cần tư vấn chọn quà?', 'Gọi hotline để được tư vấn chọn quà phù hợp.'),
    ],
  },
  {
    key: 'women-day', label: 'Quốc tế Phụ nữ 8/3', description: 'Đầu trang, lời tri ân, sản phẩm, chọn theo ngân sách, cam kết, đặt quà số lượng.',
    title: 'Quà 8/3', seoDescription: 'Quà tặng 8/3 từ Phúc Vị Foods cho mẹ, vợ, đồng nghiệp nữ.',
    blocks: [
      { type: 'hero', eyebrow: 'Quốc tế Phụ nữ 8/3', title: 'Quà ngon tặng một nửa thế giới', text: `${PLACEHOLDER_MARK} giới thiệu ngắn về quà 8/3.`, ctaLabel: 'Xem quà 8/3', ctaUrl: '/search' },
      { type: 'text', title: 'Lời tri ân gửi phái đẹp', text: `${PLACEHOLDER_MARK} tặng ai (mẹ, vợ, đồng nghiệp), ý nghĩa món quà.`, imageSide: 'right' },
      { type: 'products', title: 'Gợi ý quà 8/3', productSlugs: [] },
      PRICE_LINKS('Chọn quà theo ngân sách'),
      POLICY_FEATURES,
      CALL_CTA('Đặt quà cho cả phòng ban?', 'Gọi hotline để được tư vấn khi đặt nhiều phần quà.'),
    ],
  },
  {
    key: 'mid-autumn', label: 'Trung thu', description: 'Đầu trang, câu chuyện, sản phẩm, chọn theo ngân sách, cam kết, gọi đặt quà.',
    title: 'Quà Trung thu', seoDescription: 'Quà Trung thu từ Phúc Vị Foods: quà biếu đậm vị Việt dịp Rằm tháng Tám.',
    blocks: [
      { type: 'hero', eyebrow: 'Rằm tháng Tám', title: 'Trung thu đoàn viên, quà biếu trọn vị', text: `${PLACEHOLDER_MARK} giới thiệu ngắn về quà Trung thu năm nay.`, ctaLabel: 'Xem quà Trung thu', ctaUrl: '/search' },
      { type: 'text', title: 'Quà biếu mùa trăng', text: `${PLACEHOLDER_MARK} câu chuyện mùa đoàn viên, gợi ý biếu ông bà, đối tác.`, imageSide: 'left' },
      { type: 'products', title: 'Gợi ý quà Trung thu', productSlugs: [] },
      PRICE_LINKS('Chọn quà theo ngân sách'),
      POLICY_FEATURES,
      CALL_CTA('Cần đặt nhiều phần quà?', 'Gọi hotline để được tư vấn chọn quà và báo giá.'),
    ],
  },
  {
    key: 'vn-women-day', label: 'Phụ nữ Việt Nam 20/10', description: 'Đầu trang, sản phẩm, lời chúc, chọn theo ngân sách, cam kết, gọi đặt quà.',
    title: 'Quà 20/10', seoDescription: 'Quà tặng 20/10 từ Phúc Vị Foods cho người phụ nữ bạn yêu thương.',
    blocks: [
      { type: 'hero', eyebrow: 'Ngày Phụ nữ Việt Nam 20/10', title: 'Gửi yêu thương qua từng món quà', text: `${PLACEHOLDER_MARK} giới thiệu ngắn về quà 20/10.`, ctaLabel: 'Xem quà 20/10', ctaUrl: '/search' },
      { type: 'products', title: 'Gợi ý quà 20/10', productSlugs: [] },
      { type: 'text', title: 'Gợi ý lời chúc', text: `${PLACEHOLDER_MARK} vài lời chúc mẫu để khách ghi kèm quà.`, imageSide: 'right' },
      PRICE_LINKS('Chọn quà theo ngân sách'),
      POLICY_FEATURES,
      CALL_CTA('Cần tư vấn chọn quà?', 'Gọi hotline để được tư vấn.'),
    ],
  },
  {
    key: 'teachers-day', label: 'Nhà giáo Việt Nam 20/11', description: 'Đầu trang, lời tri ân, sản phẩm, chọn theo ngân sách, cam kết, đặt quà theo lớp.',
    title: 'Quà 20/11', seoDescription: 'Quà tri ân thầy cô ngày 20/11 từ Phúc Vị Foods.',
    blocks: [
      { type: 'hero', eyebrow: 'Ngày Nhà giáo Việt Nam 20/11', title: 'Món quà tri ân thầy cô', text: `${PLACEHOLDER_MARK} giới thiệu ngắn về quà 20/11.`, ctaLabel: 'Xem quà 20/11', ctaUrl: '/search' },
      { type: 'text', title: 'Tấm lòng tri ân', text: `${PLACEHOLDER_MARK} ý nghĩa món quà, gợi ý cho phụ huynh và học sinh.`, imageSide: 'left' },
      { type: 'products', title: 'Gợi ý quà 20/11', productSlugs: [] },
      PRICE_LINKS('Chọn quà theo ngân sách'),
      POLICY_FEATURES,
      CALL_CTA('Đặt quà chung cho cả lớp?', 'Gọi hotline để được tư vấn khi đặt nhiều phần quà.'),
    ],
  },
  {
    key: 'noel', label: 'Noel, cuối năm', description: 'Đầu trang, sản phẩm, chọn theo ngân sách, cam kết, gọi đặt quà.',
    title: 'Quà Noel', seoDescription: 'Quà Noel và cuối năm từ Phúc Vị Foods.',
    blocks: [
      { type: 'hero', eyebrow: 'Mùa Giáng sinh', title: 'Món quà ấm áp cho mùa lễ cuối năm', text: `${PLACEHOLDER_MARK} giới thiệu ngắn về quà Noel.`, ctaLabel: 'Xem gợi ý quà', ctaUrl: '/search' },
      { type: 'products', title: 'Gợi ý quà tặng', productSlugs: [] },
      PRICE_LINKS('Chọn quà theo ngân sách'),
      POLICY_FEATURES,
      CALL_CTA('Cần tư vấn chọn quà?', 'Gọi hotline để được tư vấn.'),
    ],
  },
  {
    key: 'sale', label: 'Khuyến mãi, săn sale', description: 'Đầu trang, thể lệ chương trình, sản phẩm khuyến mãi, chọn theo ngân sách, cam kết, mua ngay.',
    title: 'Khuyến mãi', seoDescription: 'Chương trình khuyến mãi của Phúc Vị Foods.',
    blocks: [
      { type: 'hero', eyebrow: 'Khuyến mãi', title: 'Ưu đãi đặc sản, săn ngay kẻo lỡ', text: `${PLACEHOLDER_MARK} tên chương trình, thời gian áp dụng, mức ưu đãi.`, ctaLabel: 'Mua ngay', ctaUrl: '/search' },
      { type: 'text', title: 'Thể lệ chương trình', text: `${PLACEHOLDER_MARK} thời gian, sản phẩm áp dụng, mã giảm giá (nếu có), điều kiện đi kèm.` },
      { type: 'products', title: 'Sản phẩm khuyến mãi', productSlugs: [] },
      PRICE_LINKS('Chọn theo ngân sách'),
      POLICY_FEATURES,
      { type: 'cta', title: 'Ưu đãi có hạn', text: `${PLACEHOLDER_MARK} nhắc hạn chót của chương trình.`, ctaLabel: 'Xem tất cả sản phẩm', ctaUrl: '/search' },
    ],
  },
  {
    key: 'business', label: 'Quà doanh nghiệp', description: 'Đầu trang, lý do chọn, sản phẩm, cam kết, liên hệ báo giá số lượng lớn.',
    title: 'Quà tặng doanh nghiệp', seoDescription: 'Quà tặng doanh nghiệp từ Phúc Vị Foods: đặc sản Việt cho đối tác, nhân viên.',
    blocks: [
      { type: 'hero', eyebrow: 'Quà doanh nghiệp', title: 'Quà tặng đối tác, nhân viên mang vị Việt', text: `${PLACEHOLDER_MARK} giới thiệu dịch vụ quà tặng doanh nghiệp.`, ctaLabel: `Gọi ${HOTLINE.display}`, ctaUrl: HOTLINE.tel },
      { type: 'text', title: 'Vì sao chọn quà từ Phúc Vị', text: `${PLACEHOLDER_MARK} điểm mạnh của sản phẩm, cách đóng gói, cách đặt số lượng lớn.`, imageSide: 'left' },
      { type: 'products', title: 'Sản phẩm gợi ý', productSlugs: [] },
      POLICY_FEATURES,
      CALL_CTA('Nhận tư vấn và báo giá', 'Cho chúng tôi biết số lượng và ngân sách, Phúc Vị sẽ gợi ý phần quà phù hợp.'),
    ],
  },
  { key: 'blank', label: 'Trang trống', description: 'Chỉ có khối đầu trang, tự thêm các khối khác.', title: '', seoDescription: '', blocks: [{ type: 'hero', title: '' }] },
];
