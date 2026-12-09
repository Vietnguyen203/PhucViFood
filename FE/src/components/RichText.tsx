import { Link } from "react-router";
import type { Inline, RichBlock } from "../lib/infoPages";

/** Một đoạn chữ trong dòng: link trong web dùng Link (không tải lại trang), link ngoài mở tab mới. */
function InlineText({ parts }: { parts: Inline[] }) {
  return (
    <>
      {parts.map((p, i) => {
        if (p.type === "bold") return <strong key={i}>{p.text}</strong>;
        if (p.type === "text") return <span key={i}>{p.text}</span>;
        if (p.href.startsWith("/")) return <Link key={i} to={p.href}>{p.text}</Link>;
        const external = /^https?:/i.test(p.href);
        return <a key={i} href={p.href} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{p.text}</a>;
      })}
    </>
  );
}

/** Hiển thị thân trang thông tin đã đọc bằng parseRichText (tiêu đề nhỏ, đoạn văn, danh sách). */
export function RichText({ blocks }: { blocks: RichBlock[] }) {
  return (
    <>
      {blocks.map((b, i) => {
        if (b.type === "heading") return <h2 key={i}><InlineText parts={b.content} /></h2>;
        if (b.type === "list") {
          const items = b.items.map((it, j) => <li key={j}><InlineText parts={it} /></li>);
          return b.ordered ? <ol key={i}>{items}</ol> : <ul key={i}>{items}</ul>;
        }
        return <p key={i}>{b.lines.map((l, j) => <span key={j}>{j > 0 && <br />}<InlineText parts={l} /></span>)}</p>;
      })}
    </>
  );
}
