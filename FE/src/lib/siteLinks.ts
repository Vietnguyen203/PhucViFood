/** Kênh mạng xã hội chính thức của Phúc Vị (chân trang trang chủ và trang CTV). Kênh chưa có link thì để rỗng: vẫn hiện biểu tượng nhưng không bấm được. */
export const SOCIAL_LINKS = {
  facebook: "https://www.facebook.com/phucvifoods",
  instagram: "",
  tiktok: "",
  youtube: "",
  zalo: "https://zalo.me/0868506166",
} as const;

export type SocialKey = keyof typeof SOCIAL_LINKS;

/** Hotline cửa hàng: chữ hiển thị và link gọi. */
export const HOTLINE = { display: "097 265 82 93", tel: "tel:0972658293" } as const;

/** Zalo tư vấn của cửa hàng (0868 506 166): link mở khung chat, không gửi kèm nội dung được. */
export const ZALO = { display: "0868 506 166", href: "https://zalo.me/0868506166" } as const;
