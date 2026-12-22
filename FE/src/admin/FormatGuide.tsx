import type { ReactNode } from "react";

/** Các kiểu gõ định dạng (khớp parseRichText ở lib/infoPages và descriptionBlocks ở lib/productDescription). */
export type FormatKind = "heading" | "subheading" | "bullet" | "numbered" | "bold" | "italic" | "underline" | "link" | "image";

const ROWS: Record<FormatKind, { code: string; result: ReactNode }> = {
  heading: { code: "## Cam kết", result: <b className="ad-format-help-heading">Cam kết</b> },
  subheading: { code: "### Giao hàng", result: <b className="ad-format-help-subheading">Giao hàng</b> },
  bullet: { code: "- Giao đúng hàng", result: <ul><li>Giao đúng hàng</li></ul> },
  numbered: { code: "1. Chọn sản phẩm", result: <ol><li>Chọn sản phẩm</li></ol> },
  bold: { code: "**097 265 82 93**", result: <b>097 265 82 93</b> },
  italic: { code: "*thơm ngon*", result: <i>thơm ngon</i> },
  underline: { code: "__miễn phí__", result: <u>miễn phí</u> },
  link: { code: "[Đơn hàng của tôi](/account)", result: <span className="ad-format-help-link">Đơn hàng của tôi</span> },
  image: { code: "![Chú thích](link ảnh)", result: <span className="ad-format-help-image">Ảnh (nút Chèn ảnh)</span> },
};

/** Các kiểu của bài viết và trang thông tin: đủ các kiểu chữ cộng ảnh xen giữa đoạn. */
export const ARTICLE_KINDS: FormatKind[] = ["heading", "subheading", "bullet", "numbered", "bold", "italic", "underline", "link", "image"];

const ALL: FormatKind[] = ["heading", "subheading", "bullet", "numbered", "bold", "italic", "underline", "link"];
const MARKERS: Partial<Record<FormatKind, string>> = { heading: "##", subheading: "###", bullet: "-", numbered: "1." };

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
      <p className="ad-format-help-notes">
        Ký hiệu đặt sát chữ{markers.length > 0 && <>; sau {markers.join(", ")} có một dấu cách</>}. Dòng trống để tách đoạn.
        {previewNote && <> {previewNote}</>}
      </p>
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
