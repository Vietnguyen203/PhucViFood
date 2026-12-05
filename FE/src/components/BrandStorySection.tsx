import type { ReactNode } from "react";
import { Link } from "react-router";
import type { BrandStory } from "../lib/brandStory";
import { paragraphs } from "../lib/landing";
import { HomeIcon } from "./Icon";

/** Nút của khối: trang trong cửa hàng dùng Link, link ngoài mở tab mới. */
function StoryLink({ url, children }: { url: string; children: ReactNode }) {
  if (url.startsWith("/")) return <Link to={url}>{children}</Link>;
  return <a href={url} target="_blank" rel="noopener noreferrer">{children}</a>;
}

/**
 * Khối "Câu chuyện thương hiệu" ở trang chủ (cũng dùng làm xem trước trong admin):
 * dải ngang gọn (logo hoặc ảnh nhỏ bên trái, chữ ở giữa, nút bên phải). Chưa có ảnh thì hiện logo.
 */
export function BrandStorySection({ story }: { story: BrandStory }) {
  return (
    <section className="home-brand" id="brand-story" aria-labelledby="brand-story-title">
      <div className="home-brand-pattern" />
      <div className={`home-brand-visual${story.imageUrl ? " is-photo" : ""}`}>
        <img src={story.imageUrl ?? "/images/phuc-vi-logo-official-transparent.png"} alt="" loading="lazy" />
      </div>
      <div className="home-brand-copy">
        {story.eyebrow && <span>{story.eyebrow}</span>}
        <h2 id="brand-story-title">{story.title}</h2>
        {paragraphs(story.body).map((p, i) => <p key={i}>{p}</p>)}
      </div>
      {story.ctaLabel && story.ctaUrl && (
        <div className="home-brand-action">
          <StoryLink url={story.ctaUrl}>{story.ctaLabel} <HomeIcon name="arrow" size={17} /></StoryLink>
        </div>
      )}
    </section>
  );
}
