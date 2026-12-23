import { useRef, type ReactNode } from "react";
import { wrapSize, type TextSize } from "../lib/inlineMarks";

/** Các kiểu gõ định dạng (khớp parseRichText ở lib/infoPages và descriptionBlocks ở lib/productDescription). */
export type FormatKind = "heading" | "subheading" | "bullet" | "numbered" | "bold" | "italic" | "underline" | "size" | "link" | "image";

const ROWS: Record<FormatKind, { code: string; result: ReactNode }> = {
  heading: { code: "## Cam kết", result: <b className="ad-format-help-heading">Cam kết</b> },
  subheading: { code: "### Giao hàng", result: <b className="ad-format-help-subheading">Giao hàng</b> },
  bullet: { code: "- Giao đúng hàng", result: <ul><li>Giao đúng hàng</li></ul> },
  numbered: { code: "1. Chọn sản phẩm", result: <ol><li>Chọn sản phẩm</li></ol> },
  bold: { code: "**0868 506 166**", result: <b>0868 506 166</b> },
  italic: { code: "*thơm ngon*", result: <i>thơm ngon</i> },
  underline: { code: "__miễn phí__", result: <u>miễn phí</u> },
  size: { code: "[to]Ưu đãi[/to]", result: <span className="rt-size-large">Ưu đãi</span> },
  link: { code: "[Đơn hàng của tôi](/account)", result: <span className="ad-format-help-link">Đơn hàng của tôi</span> },
  image: { code: "![Chú thích](link ảnh)", result: <span className="ad-format-help-image">Ảnh (nút Chèn ảnh)</span> },
};

/** Các kiểu của bài viết và trang thông tin: đủ các kiểu chữ cộng ảnh xen giữa đoạn. */
export const ARTICLE_KINDS: FormatKind[] = ["heading", "subheading", "bullet", "numbered", "bold", "italic", "underline", "size", "link", "image"];

const ALL: FormatKind[] = ["heading", "subheading", "bullet", "numbered", "bold", "italic", "underline", "size", "link"];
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
        {kinds.includes("size") && <> Cỡ chữ: [nhỏ], [to], [rất to], hoặc bôi đen chữ rồi bấm nút Cỡ chữ.</>}
        {previewNote && <> {previewNote}</>}
      </p>
    </aside>
  );
}

const SIZE_BUTTONS: Array<{ size: TextSize; label: string }> = [
  { size: "small", label: "Nhỏ" },
  { size: "large", label: "To" },
  { size: "xlarge", label: "Rất to" },
];

/**
 * Ô nhập (children) kèm bảng Cách gõ bên phải; khung hẹp (hộp thoại, điện thoại) thì bảng xuống dưới ô.
 * Có kiểu "size": thêm hàng nút Cỡ chữ, bọc chữ đang bôi đen trong ô nhập vừa dùng (ô có nhiều ô nhập như mô tả sản phẩm
 * thì là ô được chọn gần nhất).
 */
export function WithFormatGuide({ children, kinds = ALL, previewNote }: { children: ReactNode; kinds?: FormatKind[]; previewNote?: string }) {
  const field = useRef<HTMLDivElement>(null);
  const lastInput = useRef<HTMLTextAreaElement | null>(null);
  const applySize = (size: TextSize) => {
    const ta = lastInput.current?.isConnected ? lastInput.current : field.current?.querySelector("textarea");
    if (!ta) return;
    const r = wrapSize(ta.value, ta.selectionStart, ta.selectionEnd, size);
    // Đặt giá trị qua setter gốc rồi phát sự kiện input để onChange của React nhận như khi gõ.
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(ta, r.text);
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    ta.focus();
    ta.setSelectionRange(r.start, r.end);
  };
  return (
    <div className="ad-format-wrap">
      <div className="ad-format-editor">
        <div className="ad-format-field" ref={field} onFocus={(e) => { if (e.target instanceof HTMLTextAreaElement) lastInput.current = e.target; }}>
          {kinds.includes("size") && (
            <div className="ad-format-sizes" role="group" aria-label="Cỡ chữ">
              <span>Cỡ chữ</span>
              {SIZE_BUTTONS.map((b) => (
                // onMouseDown chặn mất vùng bôi đen khi bấm nút.
                <button key={b.size} type="button" className="ad-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => applySize(b.size)}>{b.label}</button>
              ))}
            </div>
          )}
          {children}
        </div>
        <FormatGuide kinds={kinds} previewNote={previewNote} />
      </div>
    </div>
  );
}
