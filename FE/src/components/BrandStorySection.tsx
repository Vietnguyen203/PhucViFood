import type { ReactNode } from "react";
import { Link } from "react-router";
import type { BrandStory } from "../lib/brandStory";
import { parseRichText } from "../lib/infoPages";
import { HomeIcon } from "./Icon";
import { RichText } from "./RichText";

/** Nút của khối: trang trong cửa hàng dùng Link, link ngoài mở tab mới. */
function StoryLink({ url, children }: { url: string; children: ReactNode }) {
  if (url.startsWith("/")) return <Link to={url}>{children}</Link>;
  return <a href={url} target="_blank" rel="noopener noreferrer">{children}</a>;
}

/** Ảnh nền mặc định (món ăn Phúc Vị, nền kem bên trái) khi admin chưa tải ảnh riêng. */
const DEFAULT_BACKDROP = "/images/brand-story-bg.webp";

/**
 * Khối "Câu chuyện thương hiệu" ở trang chủ (cũng dùng làm xem trước trong admin):
 * dải ngang nền kem, chữ và nút bên trái, ảnh món ăn bên phải mờ dần sang trái (ảnh admin tải lên thay ảnh mặc định).
 * Điện thoại: chữ ở trên, ảnh ở dưới mờ dần lên trên.
 */
export function BrandStorySection({ story }: { story: BrandStory }) {
  return (
    <section className="home-brand has-backdrop" id="brand-story" aria-labelledby="brand-story-title">
      <span className="home-brand-photo" aria-hidden="true" style={{ backgroundImage: `url(${story.imageUrl || DEFAULT_BACKDROP})` }} />
      <div className="home-brand-copy">
        {story.eyebrow && <span>{story.eyebrow}</span>}
        <h2 id="brand-story-title">{story.title}</h2>
        <RichText blocks={parseRichText(story.body)} headingLevel={3} />
        {story.ctaLabel && story.ctaUrl && (
          <div className="home-brand-action">
            <StoryLink url={story.ctaUrl}>{story.ctaLabel} <HomeIcon name="arrow" size={17} /></StoryLink>
          </div>
        )}
      </div>
    </section>
  );
}
