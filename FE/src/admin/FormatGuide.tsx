import type { ReactNode } from "react";

/** Các kiểu gõ định dạng (khớp parseRichText ở lib/infoPages và descriptionBlocks ở lib/productDescription). */
export type FormatKind = "heading" | "bullet" | "numbered" | "bold" | "link";

const ROWS: Record<FormatKind, { code: string; result: ReactNode }> = {
  heading: { code: "## Cam kết", result: <b className="ad-format-help-heading">Cam kết</b> },
  bullet: { code: "- Giao đúng hàng", result: <ul><li>Giao đúng hàng</li></ul> },
  numbered: { code: "1. Chọn sản phẩm", result: <ol><li>Chọn sản phẩm</li></ol> },
  bold: { code: "**097 265 82 93**", result: <b>097 265 82 93</b> },
  link: { code: "[Tra cứu đơn](/orders)", result: <span className="ad-format-help-link">Tra cứu đơn</span> },
};

const ALL: FormatKind[] = ["heading", "bullet", "numbered", "bold", "link"];
const MARKERS: Partial<Record<FormatKind, string>> = { heading: "##", bullet: "-", numbered: "1." };

/**
 * Bảng "Cách gõ": gõ gì thì khách thấy gì. Chỉ liệt kê các kiểu mà trang khách của ô đó hiển thị được
 * (vd mô tả sản phẩm chưa có danh sách số và link nên không ghi).
 */
export function FormatGuide({ kinds = ALL, previewNote }: { kinds?: FormatKind[]; previewNote?: string }) {
  const markers = kinds.map((k) => MARKERS[k]).filter((m): m is string => !!m);
  return (
    <aside className="ad-format-help" aria-label="Cách gõ định dạng">
      <h3>Cách gõ</h3>
      <table>
        <thead><tr><th>Gõ</th><th>Khách thấy</th></tr></thead>
        <tbody>{kinds.map((k) => <tr key={k}><td><code>{ROWS[k].code}</code></td><td>{ROWS[k].result}</td></tr>)}</tbody>
      </table>
      <ul className="ad-format-help-notes">
        {markers.length > 0 && <li>Sau {markers.map((m, i) => <span key={m}>{i > 0 && ", "}<code>{m}</code></span>)} phải có <b>một dấu cách</b>.</li>}
        <li>Để <b>một dòng trống</b> giữa hai đoạn văn.</li>
        {kinds.includes("link") && <li>Link: chữ trong <code>[ ]</code>, đường dẫn trong <code>( )</code>. Dùng được trang trong web (<code>/orders</code>), <code>https://...</code>, <code>tel:0972658293</code>, <code>mailto:...</code>.</li>}
        {previewNote && <li>{previewNote}</li>}
      </ul>
    </aside>
  );
}

/** Ô nhập (children) kèm bảng Cách gõ bên phải; khung hẹp (hộp thoại, điện thoại) thì bảng xuống dưới ô. */
export function WithFormatGuide({ children, kinds, previewNote }: { children: ReactNode; kinds?: FormatKind[]; previewNote?: string }) {
  return (
    <div className="ad-format-wrap">
      <div className="ad-format-editor">
        <div className="ad-format-field">{children}</div>
        <FormatGuide kinds={kinds} previewNote={previewNote} />
      </div>
    </div>
  );
}
