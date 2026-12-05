// Khối "Câu chuyện thương hiệu" ở trang chủ: admin sửa ở /admin/brand-story (API /site-contents/brand-story).
import { api } from './api';

export interface BrandStory {
  isVisible: boolean;
  eyebrow: string | null;
  title: string;
  /** Đoạn văn tách bằng dòng trống. */
  body: string;
  imageUrl: string | null;
  ctaLabel: string | null;
  ctaUrl: string | null;
}

/** Đoạn giới thiệu chung (cũng là đoạn đầu trang Giới thiệu), dùng làm nội dung mặc định khi admin chưa nhập. */
export const ABOUT_INTRO = 'Phúc Vị Foods tuyển chọn đặc sản và thực phẩm Việt từ các vùng miền, đóng gói cẩn thận và giao đến tận nhà. Chúng tôi muốn gìn giữ hương vị quen thuộc và trao gửi niềm vui trong từng sản phẩm.';

/** Nội dung khi admin chưa lưu lần nào: lấy từ trang Giới thiệu, không thêm số liệu hay lời hứa mới. */
export const DEFAULT_BRAND_STORY: BrandStory = {
  isVisible: true,
  eyebrow: 'Câu chuyện Phúc Vị',
  title: 'Gìn giữ hương vị quen thuộc',
  body: ABOUT_INTRO,
  imageUrl: null,
  ctaLabel: 'Tìm hiểu về Phúc Vị',
  ctaUrl: '/info/about',
};

type PublicBrandStory = ({ configured: true } & BrandStory) | { configured: false };

/** Câu chuyện sẽ hiện ở trang chủ: chưa cấu hình thì dùng mặc định, admin tắt thì null (không hiện khối). */
export function resolveBrandStory(raw: PublicBrandStory): BrandStory | null {
  if (!raw.configured) return DEFAULT_BRAND_STORY;
  const { configured: _configured, ...story } = raw;
  return story.isVisible ? story : null;
}

export async function fetchBrandStory(signal?: AbortSignal): Promise<BrandStory | null> {
  return resolveBrandStory((await api<PublicBrandStory>('/public/site-contents/brand-story', { signal })).data);
}
