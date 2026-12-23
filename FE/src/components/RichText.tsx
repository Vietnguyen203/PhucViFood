import { Link } from "react-router";
import type { Inline, RichBlock } from "../lib/infoPages";

/** Một đoạn chữ trong dòng: link trong web dùng Link (không tải lại trang), link ngoài mở tab mới. */
function InlineText({ parts }: { parts: Inline[] }) {
  return (
    <>
      {parts.map((p, i) => (p.size ? <span key={i} className={`rt-size-${p.size}`}><InlinePart part={p} /></span> : <InlinePart key={i} part={p} />))}
    </>
  );
}

function InlinePart({ part: p }: { part: Inline }) {
  if (p.type === "bold") return <strong>{p.text}</strong>;
  if (p.type === "italic") return <em>{p.text}</em>;
  if (p.type === "underline") return <u>{p.text}</u>;
  if (p.type === "text") return <span>{p.text}</span>;
  if (p.href.startsWith("/")) return <Link className="rt-link" to={p.href}>{p.text}</Link>;
  const external = /^https?:/i.test(p.href);
  return <a className="rt-link" href={p.href} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{p.text}</a>;
}

/**
 * Hiển thị văn bản admin gõ đã đọc bằng parseRichText (tiêu đề nhỏ, tiêu đề phụ, đoạn văn, danh sách, chữ đậm, link).
 * Dùng chung cho trang thông tin, bài viết, câu chuyện thương hiệu, landing page. headingLevel: thẻ tiêu đề nhỏ
 * (h2 khi văn bản là thân trang; h3 khi nằm dưới một tiêu đề h2 của khối).
 */
export function RichText({ blocks, headingLevel = 2 }: { blocks: RichBlock[]; headingLevel?: 2 | 3 }) {
  const H = headingLevel === 3 ? "h3" : "h2";
  const Sub = headingLevel === 3 ? "h4" : "h3";
  return (
    <>
      {blocks.map((b, i) => {
        if (b.type === "heading") {
          return b.sub
            ? <Sub key={i} className="rt-heading rt-subheading"><InlineText parts={b.content} /></Sub>
            : <H key={i} className="rt-heading"><InlineText parts={b.content} /></H>;
        }
        if (b.type === "image") {
          return (
            <figure key={i} className="rt-figure">
              <img src={b.src} alt={b.caption} loading="lazy" decoding="async" />
              {b.caption && <figcaption>{b.caption}</figcaption>}
            </figure>
          );
        }
        if (b.type === "list") {
          const items = b.items.map((it, j) => <li key={j}><InlineText parts={it} /></li>);
          return b.ordered ? <ol key={i} className="rt-list">{items}</ol> : <ul key={i} className="rt-list">{items}</ul>;
        }
        return <p key={i}>{b.lines.map((l, j) => <span key={j}>{j > 0 && <br />}<InlineText parts={l} /></span>)}</p>;
      })}
    </>
  );
}
