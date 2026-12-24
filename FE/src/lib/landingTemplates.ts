import { SHIPPING_ESTIMATE } from './cart';
import { blockAnchors, withCoreBlocks, type LandingBlock, type LandingTheme } from './landing';
import { formatVnd } from './money';
import { HOTLINE, ZALO } from './siteLinks';

/**
 * Mẫu dựng sẵn khi tạo landing page: xếp sẵn khối và gợi ý chữ để admin sửa lại.
 * Mọi mẫu cùng bố cục trang Quà Tết, chỉ khác chữ theo dịp và chủ đề (màu, hiệu ứng). Chỉ điền điều có thật: cam kết lấy đúng chính sách đang có (giống dải cam kết trang chủ), hotline thật, khoảng giá có sẵn ở trang tìm kiếm.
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

/** Nội dung riêng của từng dịp; bố cục chung lấy theo trang Quà Tết (xem `standard`). */
interface Occasion {
  key: string; label: string; theme: LandingTheme; effects: string; title: string; seoDescription: string;
  hero: { eyebrow: string; title: string; ctaLabel: string };
  countdown: { title: string; text: string; endedText: string };
  sets: string; products: string; letter: string;
  audience: { title: string; items: Array<{ label: string; text: string }> };
  cta: { title: string; text: string };
}

/** Thư ngỏ theo dịp: nội dung để admin tự viết. */
const LETTER = (title: string): LandingBlock => ({
  type: 'letter', eyebrow: 'Thư ngỏ', title, greeting: 'Kính gửi Quý Khách hàng và Quý Đối tác,',
  text: `${PLACEHOLDER_MARK} lời ngỏ của Phúc Vị gửi khách dịp này: ý nghĩa của mùa lễ, tâm huyết khi chọn quà.`, signature: 'Phúc Vị Foods',
});

/** Thẻ set quà: admin đặt tên, ảnh, giá cho từng set (lưu trang là có sản phẩm bán); bấm thẻ mở cửa sổ ảnh, mua hoặc nhắn Zalo. */
const SET_CARDS = (title: string): LandingBlock => ({
  type: 'links', layout: 'cards', title,
  items: [1, 2, 3].map((n) => ({ label: `${PLACEHOLDER_MARK} tên set ${n}`, linkUrl: ZALO.href })),
});

/**
 * Bố cục chuẩn mọi mẫu, theo trang Quà Tết đang chạy: Banner → Giới thiệu → Đếm ngược → Set quà → Sản phẩm → Thư ngỏ
 * → Tặng ai → Cam kết → Gọi đặt quà. Các dịp chỉ khác chữ và chủ đề (màu, hiệu ứng).
 */
function standard(o: Occasion): LandingTemplate {
  const anchor = `#${blockAnchors([{ type: 'products', title: o.products } as LandingBlock])[0]}`;
  return {
    key: o.key, label: o.label, theme: o.theme, title: o.title, seoDescription: o.seoDescription,
    description: `Banner, giới thiệu, đếm ngược, set quà, sản phẩm, thư ngỏ, tặng ai, cam kết, gọi đặt quà. ${o.effects}`,
    blocks: [
      { type: 'hero', eyebrow: o.hero.eyebrow, title: o.hero.title, text: `${PLACEHOLDER_MARK} giới thiệu ngắn về quà dịp này.`, ctaLabel: o.hero.ctaLabel, ctaUrl: anchor },
      { type: 'text', title: 'Câu chuyện món quà', text: `${PLACEHOLDER_MARK} câu chuyện, ý nghĩa món quà dịp này.`, imageSide: 'right' },
      // Ngày giờ để trống: admin tự đặt, lưu sẽ nhắc nếu chưa chọn. Có sẵn lời khi hết giờ để khối không tự ẩn.
      { type: 'countdown', eyebrow: 'Đếm ngược', title: o.countdown.title, text: o.countdown.text, endsAt: '', endedText: o.countdown.endedText, ctaLabel: o.hero.ctaLabel, ctaUrl: anchor },
      SET_CARDS(o.sets),
      { type: 'products', title: o.products, productSlugs: [] },
      LETTER(o.letter),
      { type: 'audience', title: o.audience.title, items: o.audience.items },
      POLICY_FEATURES,
      { type: 'cta', title: o.cta.title, text: o.cta.text, ctaLabel: `Gọi ${HOTLINE.display}`, ctaUrl: HOTLINE.tel },
    ],
  };
}

const ORDER_CTA = { title: 'Cần đặt nhiều phần quà?', text: 'Gọi hotline để được tư vấn chọn quà và báo giá.' };
const DEADLINE = (what: string) => `${PLACEHOLDER_MARK} hạn đặt quà để kịp giao trước ${what}.`;

const OCCASIONS: Occasion[] = [
  {
    key: 'tet', label: 'Quà Tết', theme: 'TET', effects: 'Màu đỏ vàng; pháo hoa, hoa mai đào rơi, câu đối.',
    title: 'Quà Tết', seoDescription: 'Quà Tết từ Phúc Vị Foods: đặc sản Việt tuyển chọn, giao tận nơi.',
    hero: { eyebrow: 'Quà Tết', title: 'Quà Tết đậm vị Việt, trao trọn yêu thương', ctaLabel: 'Xem quà Tết' },
    countdown: { title: 'Còn bao lâu nữa là Tết?', text: DEADLINE('Tết'), endedText: 'Chúc mừng năm mới! Phúc Vị kính chúc Quý khách một năm an khang, thịnh vượng.' },
    sets: 'Set quà Tết', products: 'Sản phẩm Tết', letter: 'Gửi lời chúc xuân an khang',
    audience: { title: 'Quà Tết dành tặng ai', items: [
      { label: 'Biếu bố mẹ, gia tiên', text: 'Gửi trọn lòng hiếu kính, tri ân nguồn cội.' },
      { label: 'Tặng người thân', text: 'Trao yêu thương, vun đắp sum vầy.' },
      { label: 'Biếu đối tác, khách hàng', text: 'Gửi lời cảm ơn, trân trọng đồng hành.' },
      { label: 'Tặng bạn bè, đồng nghiệp', text: 'Chúc năm mới may mắn, gắn kết bền lâu.' },
    ] },
    cta: ORDER_CTA,
  },
  {
    key: 'valentine', label: 'Valentine 14/2', theme: 'VALENTINE', effects: 'Màu hồng đỏ.',
    title: 'Quà Valentine', seoDescription: 'Quà Valentine 14/2 từ Phúc Vị Foods: món ngon trao người thương.',
    hero: { eyebrow: 'Valentine 14/2', title: 'Trao vị ngon, gửi yêu thương', ctaLabel: 'Xem quà Valentine' },
    countdown: { title: 'Còn bao lâu nữa là Valentine?', text: DEADLINE('ngày 14/2'), endedText: 'Chúc bạn một mùa Valentine ngọt ngào bên người thương.' },
    sets: 'Set quà Valentine', products: 'Sản phẩm Valentine', letter: 'Gửi trọn yêu thương',
    audience: { title: 'Quà Valentine dành tặng ai', items: [
      { label: 'Người yêu', text: 'Món quà ngọt ngào cho một nửa yêu thương.' },
      { label: 'Vợ, chồng', text: 'Hâm nóng yêu thương sau bao năm gắn bó.' },
      { label: 'Bạn bè thân', text: 'Gửi lời cảm ơn vì luôn bên cạnh.' },
      { label: 'Gia đình', text: 'Yêu thương không chỉ dành cho đôi lứa.' },
    ] },
    cta: { title: 'Cần tư vấn chọn quà?', text: 'Gọi hotline để được tư vấn chọn quà phù hợp.' },
  },
  {
    key: 'women-day', label: 'Quốc tế Phụ nữ 8/3', theme: 'VALENTINE', effects: 'Màu hồng đỏ.',
    title: 'Quà 8/3', seoDescription: 'Quà tặng 8/3 từ Phúc Vị Foods cho mẹ, vợ, đồng nghiệp nữ.',
    hero: { eyebrow: 'Quốc tế Phụ nữ 8/3', title: 'Quà ngon tặng một nửa thế giới', ctaLabel: 'Xem quà 8/3' },
    countdown: { title: 'Còn bao lâu nữa là 8/3?', text: DEADLINE('ngày 8/3'), endedText: 'Chúc mừng ngày Quốc tế Phụ nữ 8/3!' },
    sets: 'Set quà 8/3', products: 'Sản phẩm quà 8/3', letter: 'Lời tri ân gửi phái đẹp',
    audience: { title: 'Quà 8/3 dành tặng ai', items: [
      { label: 'Mẹ', text: 'Cảm ơn mẹ vì yêu thương vô bờ.' },
      { label: 'Vợ, người yêu', text: 'Món quà thay lời yêu thương.' },
      { label: 'Đồng nghiệp nữ', text: 'Gửi lời chúc vui vẻ, thành công.' },
      { label: 'Cô giáo, chị em', text: 'Tri ân những người phụ nữ bên cạnh.' },
    ] },
    cta: { title: 'Đặt quà cho cả phòng ban?', text: 'Gọi hotline để được tư vấn khi đặt nhiều phần quà.' },
  },
  {
    key: 'mid-autumn', label: 'Trung thu', theme: 'MID_AUTUMN', effects: 'Màu cam, tím đêm; trăng, đèn lồng.',
    title: 'Quà Trung thu', seoDescription: 'Quà Trung thu từ Phúc Vị Foods: quà biếu đậm vị Việt dịp Rằm tháng Tám.',
    hero: { eyebrow: 'Rằm tháng Tám', title: 'Trung thu đoàn viên, quà biếu trọn vị', ctaLabel: 'Xem quà Trung thu' },
    countdown: { title: 'Còn bao lâu nữa là Trung thu?', text: DEADLINE('Rằm tháng Tám'), endedText: 'Chúc Quý khách một mùa Trung thu đoàn viên, ấm áp.' },
    sets: 'Set quà Trung thu', products: 'Sản phẩm Trung thu', letter: 'Mùa trăng đoàn viên',
    audience: { title: 'Quà Trung thu dành tặng ai', items: [
      { label: 'Biếu ông bà, bố mẹ', text: 'Trọn vẹn lòng hiếu thảo mùa đoàn viên.' },
      { label: 'Tặng gia đình, người thân', text: 'Sum vầy bên mâm cỗ đêm rằm.' },
      { label: 'Biếu đối tác, khách hàng', text: 'Gửi lời cảm ơn, trân trọng đồng hành.' },
      { label: 'Tặng bạn bè, đồng nghiệp', text: 'Chia vui mùa trăng tròn.' },
    ] },
    cta: ORDER_CTA,
  },
  {
    key: 'vn-women-day', label: 'Phụ nữ Việt Nam 20/10', theme: 'VALENTINE', effects: 'Màu hồng đỏ.',
    title: 'Quà 20/10', seoDescription: 'Quà tặng 20/10 từ Phúc Vị Foods cho người phụ nữ bạn yêu thương.',
    hero: { eyebrow: 'Ngày Phụ nữ Việt Nam 20/10', title: 'Gửi yêu thương qua từng món quà', ctaLabel: 'Xem quà 20/10' },
    countdown: { title: 'Còn bao lâu nữa là 20/10?', text: DEADLINE('ngày 20/10'), endedText: 'Chúc mừng ngày Phụ nữ Việt Nam 20/10!' },
    sets: 'Set quà 20/10', products: 'Sản phẩm quà 20/10', letter: 'Gửi người phụ nữ Việt',
    audience: { title: 'Quà 20/10 dành tặng ai', items: [
      { label: 'Mẹ', text: 'Cảm ơn mẹ vì yêu thương vô bờ.' },
      { label: 'Vợ, người yêu', text: 'Món quà thay lời yêu thương.' },
      { label: 'Đồng nghiệp nữ', text: 'Gửi lời chúc vui vẻ, thành công.' },
      { label: 'Bà, chị em gái', text: 'Tri ân những người phụ nữ trong gia đình.' },
    ] },
    cta: { title: 'Cần tư vấn chọn quà?', text: 'Gọi hotline để được tư vấn.' },
  },
  {
    key: 'teachers-day', label: 'Nhà giáo Việt Nam 20/11', theme: 'DEFAULT', effects: 'Màu thương hiệu.',
    title: 'Quà 20/11', seoDescription: 'Quà tri ân thầy cô ngày 20/11 từ Phúc Vị Foods.',
    hero: { eyebrow: 'Ngày Nhà giáo Việt Nam 20/11', title: 'Món quà tri ân thầy cô', ctaLabel: 'Xem quà 20/11' },
    countdown: { title: 'Còn bao lâu nữa là 20/11?', text: DEADLINE('ngày 20/11'), endedText: 'Kính chúc thầy cô ngày 20/11 an vui, hạnh phúc.' },
    sets: 'Set quà 20/11', products: 'Sản phẩm quà 20/11', letter: 'Tấm lòng tri ân',
    audience: { title: 'Quà 20/11 dành tặng ai', items: [
      { label: 'Thầy cô chủ nhiệm', text: 'Cảm ơn người lái đò tận tụy.' },
      { label: 'Thầy cô bộ môn', text: 'Tri ân từng bài giảng tâm huyết.' },
      { label: 'Thầy cô cũ', text: 'Nhớ ơn người đã dìu dắt năm xưa.' },
      { label: 'Ban giám hiệu', text: 'Gửi lời cảm ơn từ phụ huynh, học sinh.' },
    ] },
    cta: { title: 'Đặt quà chung cho cả lớp?', text: 'Gọi hotline để được tư vấn khi đặt nhiều phần quà.' },
  },
  {
    key: 'noel', label: 'Noel, cuối năm', theme: 'NOEL', effects: 'Màu xanh thông, đỏ; tuyết rơi.',
    title: 'Quà Noel', seoDescription: 'Quà Noel và cuối năm từ Phúc Vị Foods.',
    hero: { eyebrow: 'Mùa Giáng sinh', title: 'Món quà ấm áp cho mùa lễ cuối năm', ctaLabel: 'Xem quà Noel' },
    countdown: { title: 'Còn bao lâu nữa là Giáng sinh?', text: DEADLINE('Giáng sinh'), endedText: 'Chúc Quý khách một mùa Giáng sinh an lành, ấm áp.' },
    sets: 'Set quà Noel', products: 'Sản phẩm Noel', letter: 'Gửi lời chúc mùa lễ an lành',
    audience: { title: 'Quà Noel dành tặng ai', items: [
      { label: 'Gia đình, người thân', text: 'Sum vầy mùa lễ cuối năm.' },
      { label: 'Người yêu', text: 'Món quà ấm áp đêm Giáng sinh.' },
      { label: 'Bạn bè, đồng nghiệp', text: 'Gửi lời cảm ơn một năm bên nhau.' },
      { label: 'Đối tác, khách hàng', text: 'Tri ân một năm đồng hành.' },
    ] },
    cta: ORDER_CTA,
  },
  {
    key: 'sale', label: 'Khuyến mãi, săn sale', theme: 'DEFAULT', effects: 'Màu thương hiệu.',
    title: 'Khuyến mãi', seoDescription: 'Chương trình khuyến mãi của Phúc Vị Foods.',
    hero: { eyebrow: 'Khuyến mãi', title: 'Ưu đãi đặc sản, săn ngay kẻo lỡ', ctaLabel: 'Mua ngay' },
    countdown: { title: 'Ưu đãi kết thúc sau', text: `${PLACEHOLDER_MARK} thời gian áp dụng, mức ưu đãi.`, endedText: 'Chương trình đã kết thúc, cảm ơn Quý khách đã ủng hộ.' },
    sets: 'Combo ưu đãi', products: 'Sản phẩm khuyến mãi', letter: 'Thể lệ chương trình',
    audience: { title: 'Ưu đãi dành cho ai', items: [
      { label: 'Khách mới', text: 'Lần đầu thử vị đặc sản Phúc Vị.' },
      { label: 'Khách quen', text: 'Cảm ơn bạn đã luôn đồng hành.' },
      { label: 'Mua làm quà', text: 'Quà ngon, giá tốt cho người thân.' },
      { label: 'Mua số lượng lớn', text: 'Gọi hotline để nhận báo giá tốt nhất.' },
    ] },
    cta: { title: 'Ưu đãi có hạn', text: 'Gọi hotline để đặt hàng nhanh hoặc nhờ tư vấn.' },
  },
  {
    key: 'business', label: 'Quà doanh nghiệp', theme: 'DEFAULT', effects: 'Màu thương hiệu.',
    title: 'Quà tặng doanh nghiệp', seoDescription: 'Quà tặng doanh nghiệp từ Phúc Vị Foods: đặc sản Việt cho đối tác, nhân viên.',
    hero: { eyebrow: 'Quà doanh nghiệp', title: 'Quà tặng đối tác, nhân viên mang vị Việt', ctaLabel: 'Xem quà doanh nghiệp' },
    countdown: { title: 'Hạn đặt quà kịp giao', text: `${PLACEHOLDER_MARK} hạn chốt đơn số lượng lớn để kịp giao.`, endedText: 'Liên hệ hotline để được tư vấn đặt quà cho đợt tiếp theo.' },
    sets: 'Set quà doanh nghiệp', products: 'Sản phẩm gợi ý', letter: 'Vì sao chọn quà từ Phúc Vị',
    audience: { title: 'Quà doanh nghiệp dành tặng ai', items: [
      { label: 'Đối tác', text: 'Gửi lời cảm ơn, trân trọng đồng hành.' },
      { label: 'Khách hàng', text: 'Tri ân khách hàng thân thiết.' },
      { label: 'Nhân viên', text: 'Ghi nhận công sức một năm làm việc.' },
      { label: 'Hội nghị, sự kiện', text: 'Quà tặng kèm theo chương trình.' },
    ] },
    cta: { title: 'Nhận tư vấn và báo giá', text: 'Cho chúng tôi biết số lượng và ngân sách, Phúc Vị sẽ gợi ý phần quà phù hợp.' },
  },
];

export const LANDING_TEMPLATES: LandingTemplate[] = [
  ...OCCASIONS.map(standard),
  { key: 'blank', label: 'Trang trống', description: 'Chỉ có các khối chính (banner, giới thiệu, sản phẩm), tự thêm các khối khác.', title: '', theme: 'DEFAULT', seoDescription: '', blocks: withCoreBlocks([{ type: 'hero', title: '' }]) },
];
