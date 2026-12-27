import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { HomeIcon } from "./Icon";
import { useMediaQuery } from "./useMediaQuery";
import { SOCIAL_LINKS, type SocialKey } from "../lib/siteLinks";
import type { LandingTheme } from "../lib/landing";

const SOCIALS: Array<[SocialKey, string]> = [["facebook", "Facebook"], ["instagram", "Instagram"], ["tiktok", "TikTok"], ["youtube", "YouTube"]];

/** Từ cỡ này trở lên (máy tính bảng, máy tính) các cột chân trang luôn mở; nhỏ hơn thì thu gọn thành mục bấm mở. */
const WIDE_QUERY = "(min-width: 600px)";

/** Một cột chân trang: trên điện thoại là mục thu gọn (bấm tiêu đề để mở), trên màn rộng luôn mở và không bấm được. */
export function FooterSection({ title, wide, className = "", children }: { title: string; wide: boolean; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className={`home-footer-column ${className}`.trim()}
      open={wide || open}
      onToggle={(e) => { if (!wide) setOpen((e.currentTarget as HTMLDetailsElement).open); }}
    >
      <summary onClick={(e) => { if (wide) e.preventDefault(); }} tabIndex={wide ? -1 : 0}>
        {title}
        <HomeIcon name="chevron" size={16} />
      </summary>
      <div className="home-footer-links">{children}</div>
    </details>
  );
}

/** Màn rộng (máy tính bảng trở lên): cột chân trang luôn mở. */
export const useFooterWide = () => useMediaQuery(WIDE_QUERY);

/** `theme`: chủ đề landing page (Tết, Noel...): chân trang gọn hơn, nền theo màu chủ đề kèm hình minh họa hai bên (landing.css). */
export function HomeFooter({ theme }: { theme?: LandingTheme } = {}) {
  const wide = useFooterWide();
  const themed = theme && theme !== "DEFAULT";
  return (
    <footer className={`home-footer${themed ? " lp-footer" : ""}`} data-theme={themed ? theme : undefined}>
      <div className="home-footer-main">
        <div className="home-footer-brand">
          <Link className="home-footer-logo" to="/" aria-label="Phúc Vị Foods, về trang chủ">
            <img src="/images/phuc-vi-logo.png" alt="Phúc Vị Foods" />
          </Link>
          <p>Gìn giữ hương vị Việt, trao gửi niềm vui trong từng sản phẩm.</p>
          <div>
            {SOCIALS.map(([key, label]) => (
              // Kênh chưa có link vẫn hiện biểu tượng nhưng không bấm được (thẻ a không có href).
              <a key={key} href={SOCIAL_LINKS[key] || undefined} target={SOCIAL_LINKS[key] ? "_blank" : undefined} rel="noopener noreferrer" aria-label={label}>
                <HomeIcon name={key as "facebook" | "instagram" | "tiktok" | "youtube"} size={16} />
              </a>
            ))}
          </div>
        </div>
        <FooterSection title="Khám phá" wide={wide}>
          <a href="/products">Danh mục sản phẩm</a>
          <a href="/#best-sellers">Sản phẩm bán chạy</a>
          <Link to="/info/about">Câu chuyện Phúc Vị</Link>
          <Link to="/news">Tin tức & Blog</Link>
        </FooterSection>
        <FooterSection title="Hỗ trợ khách hàng" wide={wide}>
          <Link to="/info/shipping">Chính sách giao hàng</Link>
          <Link to="/info/returns">Chính sách đổi trả</Link>
          <Link to="/info/payment">Hướng dẫn thanh toán</Link>
          <Link to="/info/contact">Liên hệ</Link>
          <Link to="/info/about">Về Phúc Vị</Link>
          <Link to="/affiliate">Chương trình CTV</Link>
          <Link to="/info/privacy">Chính sách bảo mật</Link>
        </FooterSection>
        <FooterSection title="Liên hệ" wide={wide} className="home-contact">
          <p>
            <HomeIcon name="pin" size={16} />
            Khu đồ thị The Manor Central Park, Xã Thanh Liệt, Huyện Thanh Trì, TP Hà Nội, Hanoi, Vietnam, Hanoi, Vietnam, Hanoi, Vietnam
          </p>
          <p>
            <HomeIcon name="phone" size={16} />
            0868 506 166
          </p>
          <p>
            <HomeIcon name="mail" size={16} />
            hwingroup.hn@gmail.com
          </p>
        </FooterSection>
      </div>
      <div className="home-footer-bottom">
        <span>© {new Date().getFullYear()} Phúc Vị Foods. All rights reserved.</span>
        <span>Hương vị của hạnh phúc</span>
      </div>
    </footer>
  );
}
