import { SHIPPING_ESTIMATE } from './cart';
import { BLOCK_INFO, CORE_BLOCKS, withCoreBlocks, type LandingBlock, type LandingTheme } from './landing';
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

export interface LandingTemplate { key: string; label: string; description: string; title: string; theme: LandingTheme; seoDescription: string; blocks: LandingBlock[] }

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

/** Chọn quà theo ngân sách: thẻ lớn theo khoảng giá, dẫn tới trang tìm kiếm đã lọc sẵn (admin thêm ảnh bộ quà, nhãn góc nếu muốn). */
const PRICE_LINKS = (title: string): LandingBlock => ({
  type: 'links', layout: 'cards', title, text: 'Bấm vào khoảng giá để xem các sản phẩm phù hợp.',
  items: PRICE_RANGES.map((r) => ({ label: r.label, linkUrl: `/search?gia=${r.key}` })),
});

/** Thư ngỏ theo dịp: nội dung để admin tự viết. */
const LETTER = (eyebrow: string, title: string): LandingBlock => ({
  type: 'letter', eyebrow, title, greeting: 'Kính gửi Quý khách,',
  text: `${PLACEHOLDER_MARK} lời ngỏ của Phúc Vị gửi khách dịp này: ý nghĩa của mùa lễ, tâm huyết khi chọn quà.`, signature: 'Phúc Vị Foods',
});

/** Quà doanh nghiệp: đặt ngay sau Tặng ai để hai khung nằm cạnh nhau; điểm mạnh để admin tự ghi (chỉ điều có thật). */
const BUSINESS: LandingBlock = {
  type: 'business', title: 'Quà tặng doanh nghiệp', text: `${PLACEHOLDER_MARK} cách đặt quà số lượng lớn cho đối tác, nhân viên.`,
  items: [{ label: `${PLACEHOLDER_MARK} vd Tư vấn theo ngân sách` }], ctaLabel: `Gọi ${HOTLINE.display}`, ctaUrl: HOTLINE.tel,
};

const CALL_CTA = (title: string, text: string): LandingBlock => ({ type: 'cta', title, text, ctaLabel: `Gọi ${HOTLINE.display}`, ctaUrl: HOTLINE.tel });

/** Mẫu gốc theo dịp; LANDING_TEMPLATES đưa về khung chung (4 khối chính ở đầu) trước khi dùng. */
const RAW_TEMPLATES: LandingTemplate[] = [
  {
    key: 'tet', label: 'Quà Tết', description: 'Ảnh tràn đầu trang, đếm ngược, thư ngỏ, sản phẩm, thẻ chọn theo ngân sách, tặng ai, cam kết, gọi đặt quà. Màu đỏ vàng, hoa mai, con giáp.',
    title: 'Quà Tết', theme: 'TET', seoDescription: 'Quà Tết từ Phúc Vị Foods: đặc sản Việt tuyển chọn, giao tận nơi.',
    blocks: [
      { type: 'hero', layout: 'cover', eyebrow: 'Quà Tết', title: 'Quà Tết đậm vị Việt, trao trọn yêu thương', text: `${PLACEHOLDER_MARK} giới thiệu ngắn về bộ quà Tết năm nay.`, ctaLabel: 'Xem quà Tết', ctaUrl: '/search', note: `${PLACEHOLDER_MARK} giá bộ quà thấp nhất, vd Bộ quà từ 150.000₫ (không có thì xóa dòng này)` },
      // Ngày giờ để trống: admin tự đặt (vd giao thừa hoặc hạn đặt quà kịp giao trước Tết), lưu sẽ nhắc nếu chưa chọn.
      // Có sẵn lời chúc khi hết giờ để khối không tự ẩn sau giao thừa.
      { type: 'countdown', eyebrow: 'Đếm ngược', title: 'Còn bao lâu nữa là Tết?', text: `${PLACEHOLDER_MARK} hạn đặt quà để kịp giao trước Tết.`, endsAt: '', endedText: 'Chúc mừng năm mới! Phúc Vị kính chúc Quý khách một năm an khang, thịnh vượng.', ctaLabel: 'Đặt quà ngay', ctaUrl: '/search' },
      LETTER('Thư ngỏ', 'Gửi lời chúc xuân an khang'),
      { type: 'products', title: 'Gợi ý quà Tết', productSlugs: [] },
      PRICE_LINKS('Chọn quà theo ngân sách'),
      { type: 'audience', title: 'Quà Tết dành tặng ai', items: [{ label: 'Ông bà, bố mẹ' }, { label: 'Họ hàng, bạn bè' }, { label: 'Thầy cô' }, { label: 'Đối tác, khách hàng' }], text: `${PLACEHOLDER_MARK} gợi ý chọn quà cho từng người nhận.`, ctaLabel: 'Xem quà Tết', ctaUrl: '/search' },
      BUSINESS,
      POLICY_FEATURES,
      CALL_CTA('Cần đặt nhiều phần quà?', 'Gọi hotline để được tư vấn chọn quà và báo giá.'),
    ],
  },
  {
    key: 'valentine', label: 'Valentine 14/2', description: 'Đầu trang, lời nhắn, sản phẩm, thẻ chọn theo ngân sách, cam kết, gọi đặt quà. Màu hồng đỏ.',
    title: 'Quà Valentine', theme: 'VALENTINE', seoDescription: 'Quà Valentine 14/2 từ Phúc Vị Foods: món ngon trao người thương.',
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
    key: 'women-day', label: 'Quốc tế Phụ nữ 8/3', description: 'Đầu trang, lời tri ân, tặng ai, sản phẩm, thẻ chọn theo ngân sách, cam kết, đặt quà số lượng. Màu hồng đỏ.',
    title: 'Quà 8/3', theme: 'VALENTINE', seoDescription: 'Quà tặng 8/3 từ Phúc Vị Foods cho mẹ, vợ, đồng nghiệp nữ.',
    blocks: [
      { type: 'hero', eyebrow: 'Quốc tế Phụ nữ 8/3', title: 'Quà ngon tặng một nửa thế giới', text: `${PLACEHOLDER_MARK} giới thiệu ngắn về quà 8/3.`, ctaLabel: 'Xem quà 8/3', ctaUrl: '/search' },
      { type: 'text', title: 'Lời tri ân gửi phái đẹp', text: `${PLACEHOLDER_MARK} ý nghĩa món quà, lời chúc gửi phái đẹp.`, imageSide: 'right' },
      { type: 'audience', title: 'Quà 8/3 dành tặng ai', items: [{ label: 'Mẹ' }, { label: 'Vợ, người yêu' }, { label: 'Đồng nghiệp nữ' }], ctaLabel: 'Xem quà 8/3', ctaUrl: '/search' },
      BUSINESS,
      { type: 'products', title: 'Gợi ý quà 8/3', productSlugs: [] },
      PRICE_LINKS('Chọn quà theo ngân sách'),
      POLICY_FEATURES,
      CALL_CTA('Đặt quà cho cả phòng ban?', 'Gọi hotline để được tư vấn khi đặt nhiều phần quà.'),
    ],
  },
  {
    key: 'mid-autumn', label: 'Trung thu', description: 'Ảnh tràn đầu trang, thư ngỏ, sản phẩm, thẻ chọn theo ngân sách, tặng ai, cam kết, gọi đặt quà. Màu cam, tím đêm.',
    title: 'Quà Trung thu', theme: 'MID_AUTUMN', seoDescription: 'Quà Trung thu từ Phúc Vị Foods: quà biếu đậm vị Việt dịp Rằm tháng Tám.',
    blocks: [
      { type: 'hero', layout: 'cover', eyebrow: 'Rằm tháng Tám', title: 'Trung thu đoàn viên, quà biếu trọn vị', text: `${PLACEHOLDER_MARK} giới thiệu ngắn về quà Trung thu năm nay.`, ctaLabel: 'Xem quà Trung thu', ctaUrl: '/search', note: `${PLACEHOLDER_MARK} giá bộ quà thấp nhất, vd Bộ quà từ 150.000₫ (không có thì xóa dòng này)` },
      LETTER('Thư ngỏ', 'Mùa trăng đoàn viên'),
      { type: 'products', title: 'Gợi ý quà Trung thu', productSlugs: [] },
      PRICE_LINKS('Chọn quà theo ngân sách'),
      { type: 'audience', title: 'Quà Trung thu dành tặng ai', items: [{ label: 'Ông bà, bố mẹ' }, { label: 'Gia đình, người thân' }, { label: 'Đối tác, khách hàng' }], text: `${PLACEHOLDER_MARK} gợi ý chọn quà cho từng người nhận.`, ctaLabel: 'Xem quà Trung thu', ctaUrl: '/search' },
      BUSINESS,
      POLICY_FEATURES,
      CALL_CTA('Cần đặt nhiều phần quà?', 'Gọi hotline để được tư vấn chọn quà và báo giá.'),
    ],
  },
  {
    key: 'vn-women-day', label: 'Phụ nữ Việt Nam 20/10', description: 'Đầu trang, sản phẩm, lời chúc, thẻ chọn theo ngân sách, cam kết, gọi đặt quà. Màu hồng đỏ.',
    title: 'Quà 20/10', theme: 'VALENTINE', seoDescription: 'Quà tặng 20/10 từ Phúc Vị Foods cho người phụ nữ bạn yêu thương.',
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
    key: 'teachers-day', label: 'Nhà giáo Việt Nam 20/11', description: 'Đầu trang, lời tri ân, sản phẩm, thẻ chọn theo ngân sách, cam kết, đặt quà theo lớp.',
    title: 'Quà 20/11', theme: 'DEFAULT', seoDescription: 'Quà tri ân thầy cô ngày 20/11 từ Phúc Vị Foods.',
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
    key: 'noel', label: 'Noel, cuối năm', description: 'Ảnh tràn đầu trang, thư ngỏ, sản phẩm, thẻ chọn theo ngân sách, tặng ai, cam kết, gọi đặt quà. Màu xanh thông, đỏ.',
    title: 'Quà Noel', theme: 'NOEL', seoDescription: 'Quà Noel và cuối năm từ Phúc Vị Foods.',
    blocks: [
      { type: 'hero', layout: 'cover', eyebrow: 'Mùa Giáng sinh', title: 'Món quà ấm áp cho mùa lễ cuối năm', text: `${PLACEHOLDER_MARK} giới thiệu ngắn về quà Noel.`, ctaLabel: 'Xem gợi ý quà', ctaUrl: '/search', note: `${PLACEHOLDER_MARK} giá bộ quà thấp nhất, vd Bộ quà từ 150.000₫ (không có thì xóa dòng này)` },
      LETTER('Thư ngỏ', 'Gửi lời chúc mùa lễ an lành'),
      { type: 'products', title: 'Gợi ý quà tặng', productSlugs: [] },
      PRICE_LINKS('Chọn quà theo ngân sách'),
      { type: 'audience', title: 'Quà Noel dành tặng ai', items: [{ label: 'Gia đình, người thân' }, { label: 'Bạn bè, đồng nghiệp' }, { label: 'Đối tác, khách hàng' }], text: `${PLACEHOLDER_MARK} gợi ý chọn quà cho từng người nhận.`, ctaLabel: 'Xem gợi ý quà', ctaUrl: '/search' },
      BUSINESS,
      POLICY_FEATURES,
      CALL_CTA('Cần tư vấn chọn quà?', 'Gọi hotline để được tư vấn.'),
    ],
  },
  {
    key: 'sale', label: 'Khuyến mãi, săn sale', description: 'Đầu trang, thể lệ chương trình, sản phẩm khuyến mãi, thẻ chọn theo ngân sách, cam kết, mua ngay.',
    title: 'Khuyến mãi', theme: 'DEFAULT', seoDescription: 'Chương trình khuyến mãi của Phúc Vị Foods.',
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
    title: 'Quà tặng doanh nghiệp', theme: 'DEFAULT', seoDescription: 'Quà tặng doanh nghiệp từ Phúc Vị Foods: đặc sản Việt cho đối tác, nhân viên.',
    blocks: [
      { type: 'hero', eyebrow: 'Quà doanh nghiệp', title: 'Quà tặng đối tác, nhân viên mang vị Việt', text: `${PLACEHOLDER_MARK} giới thiệu dịch vụ quà tặng doanh nghiệp.`, ctaLabel: `Gọi ${HOTLINE.display}`, ctaUrl: HOTLINE.tel },
      { type: 'text', title: 'Vì sao chọn quà từ Phúc Vị', text: `${PLACEHOLDER_MARK} điểm mạnh của sản phẩm, cách đóng gói, cách đặt số lượng lớn.`, imageSide: 'left' },
      { type: 'products', title: 'Sản phẩm gợi ý', productSlugs: [] },
      POLICY_FEATURES,
      CALL_CTA('Nhận tư vấn và báo giá', 'Cho chúng tôi biết số lượng và ngân sách, Phúc Vị sẽ gợi ý phần quà phù hợp.'),
    ],
  },
  { key: 'blank', label: 'Trang trống', description: 'Chỉ có khối đầu trang, tự thêm các khối khác.', title: '', theme: 'DEFAULT', seoDescription: '', blocks: [{ type: 'hero', title: '' }] },
];

/** Giới thiệu mặc định khi mẫu chưa có đoạn giới thiệu riêng: ảnh một bên, câu chuyện một bên. */
const INTRO: LandingBlock = { type: 'text', title: 'Câu chuyện món quà', text: `${PLACEHOLDER_MARK} câu chuyện, ý nghĩa món quà dịp này.`, imageSide: 'left' };
/** Danh mục để trống: admin chọn danh mục có sẵn (lưu sẽ nhắc nếu chưa chọn). */
const CATEGORIES: LandingBlock = { type: 'categories', title: 'Chọn theo dòng sản phẩm', items: [{ categorySlug: '' }] };

/**
 * Khung chung mọi landing page: Banner → Giới thiệu → Danh mục → Sản phẩm, rồi các khối riêng của dịp.
 * Mô tả mẫu liệt kê các khối thêm sau 4 khối chính.
 */
function toCommonLayout(t: LandingTemplate): LandingTemplate {
  if (t.key === 'blank') return { ...t, blocks: withCoreBlocks(t.blocks), description: 'Chỉ có 4 khối chính (banner, giới thiệu, danh mục, sản phẩm), tự thêm các khối khác.' };
  const hasIntro = t.blocks.some((b) => b.type === 'text');
  const blocks = withCoreBlocks([
    ...t.blocks.map((b) => { if (b.type !== 'hero') return b; const { layout: _layout, ...rest } = b; return rest; }),
    ...(hasIntro ? [] : [INTRO]),
    CATEGORIES,
  ]);
  const extras = blocks.slice(CORE_BLOCKS.length).map((b) => BLOCK_INFO[b.type].label.toLowerCase());
  const colors = /Màu [^.]*\./.exec(t.description)?.[0];
  return { ...t, blocks, description: `Banner, giới thiệu, danh mục, sản phẩm; thêm ${extras.join(', ')}.${colors ? ` ${colors}` : ''}` };
}

export const LANDING_TEMPLATES: LandingTemplate[] = RAW_TEMPLATES.map(toCommonLayout);
