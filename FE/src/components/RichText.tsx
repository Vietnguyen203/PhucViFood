import { Link } from "react-router";
import type { Inline, RichBlock } from "../lib/infoPages";

/** Một đoạn chữ trong dòng: link trong web dùng Link (không tải lại trang), link ngoài mở tab mới. */
function InlineText({ parts }: { parts: Inline[] }) {
  return (
    <>
      {parts.map((p, i) => {
        if (p.type === "bold") return <strong key={i}>{p.text}</strong>;
        if (p.type === "text") return <span key={i}>{p.text}</span>;
        if (p.href.startsWith("/")) return <Link key={i} className="rt-link" to={p.href}>{p.text}</Link>;
        const external = /^https?:/i.test(p.href);
        return <a key={i} className="rt-link" href={p.href} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{p.text}</a>;
      })}
    </>
  );
}

/**
 * Hiển thị văn bản admin gõ đã đọc bằng parseRichText (tiêu đề nhỏ, đoạn văn, danh sách, chữ đậm, link).
 * Dùng chung cho trang thông tin, bài viết, câu chuyện thương hiệu, landing page. headingLevel: thẻ tiêu đề nhỏ
 * (h2 khi văn bản là thân trang; h3 khi nằm dưới một tiêu đề h2 của khối).
 */
export function RichText({ blocks, headingLevel = 2 }: { blocks: RichBlock[]; headingLevel?: 2 | 3 }) {
  const H = headingLevel === 3 ? "h3" : "h2";
  return (
    <>
      {blocks.map((b, i) => {
        if (b.type === "heading") return <H key={i} className="rt-heading"><InlineText parts={b.content} /></H>;
        if (b.type === "list") {
          const items = b.items.map((it, j) => <li key={j}><InlineText parts={it} /></li>);
          return b.ordered ? <ol key={i} className="rt-list">{items}</ol> : <ul key={i} className="rt-list">{items}</ul>;
        }
        return <p key={i}>{b.lines.map((l, j) => <span key={j}>{j > 0 && <br />}<InlineText parts={l} /></span>)}</p>;
      })}
    </>
  );
}
