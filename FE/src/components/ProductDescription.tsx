import type { DescBlock, DescLine } from "../lib/productDescription";
import { inlineParts } from "../lib/productDescription";

/** Chữ một dòng: phần **đậm** thành <strong>, cỡ chữ thành lớp rt-size-*, còn lại là chữ thường (React tự thoát ký tự, không chèn HTML). */
function Inline({ text }: { text: string }) {
  return <>{inlineParts(text).map((p, i) => {
    const el = p.bold ? <strong>{p.text}</strong> : p.italic ? <em>{p.text}</em> : p.underline ? <u>{p.text}</u> : <span>{p.text}</span>;
    return <span key={i} className={p.size ? `rt-size-${p.size}` : undefined}>{el}</span>;
  })}</>;
}

function Line({ line }: { line: DescLine }) {
  return <>{line.label && <b><Inline text={line.label} />: </b>}<Inline text={line.text} /></>;
}

/** Hiển thị mô tả đã tách khối: tiêu đề nhỏ, đoạn văn, danh sách gạch đầu dòng. Dùng ở trang sản phẩm và xem trước trong admin. */
export function DescriptionBlocks({ blocks }: { blocks: DescBlock[] }) {
  return (
    <>
      {blocks.map((b, i) => {
        if (b.kind === "heading") return <h3 key={i}>{b.text}</h3>;
        if (b.kind === "list") return <ul key={i}>{b.items.map((l, j) => <li key={j}><Line line={l} /></li>)}</ul>;
        return <p key={i}>{b.lines.map((l, j) => <span key={j}><Line line={l} /></span>)}</p>;
      })}
    </>
  );
}
