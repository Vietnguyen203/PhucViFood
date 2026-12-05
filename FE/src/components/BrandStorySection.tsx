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

/** Khối "Câu chuyện thương hiệu" ở trang chủ (cũng dùng làm xem trước trong admin). Chưa có ảnh thì hiện logo. */
export function BrandStorySection({ story }: { story: BrandStory }) {
  return (
    <section className="home-story" id="brand-story" aria-labelledby="brand-story-title">
      <div className={`home-story-visual${story.imageUrl ? "" : " is-logo"}`}>
        {story.imageUrl
          ? <img src={story.imageUrl} alt="" loading="lazy" />
          : <img src="/images/phuc-vi-logo-official-transparent.png" alt="" />}
      </div>
      <div className="home-story-copy">
        {story.eyebrow && <span>{story.eyebrow}</span>}
        <h2 id="brand-story-title">{story.title}</h2>
        {paragraphs(story.body).map((p, i) => <p key={i}>{p}</p>)}
        {story.ctaLabel && story.ctaUrl && (
          <StoryLink url={story.ctaUrl}>{story.ctaLabel} <HomeIcon name="arrow" size={16} /></StoryLink>
        )}
      </div>
    </section>
  );
}
