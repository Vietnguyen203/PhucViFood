import { useRef, useState } from "react";
import { DESCRIPTION_MAX, SECTION_TITLE_MAX, parseSections, serializeSections, type DescSection } from "../lib/descriptionSections";
import { moveItem } from "../lib/productGallery";
import { IconButton } from "./icons";

type Block = DescSection & { key: number };

/**
 * Mô tả chi tiết dạng khối: mỗi khối có tiêu đề (khách thấy in đậm, in hoa) và nội dung; thêm, xóa, đổi thứ tự khối.
 * Lưu vẫn là một đoạn chữ (xem lib/descriptionSections), mô tả cũ tự tách thành khối khi mở form.
 */
export function DescriptionField({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string }) {
  const seq = useRef(0);
  const make = (s: DescSection): Block => ({ ...s, key: ++seq.current });
  const [blocks, setBlocks] = useState<Block[]>(() => {
    const parsed = parseSections(value);
    return (parsed.length ? parsed : [{ title: "", body: "" }]).map(make);
  });
  const focusKey = useRef<number | null>(null);

  function update(next: Block[]) {
    const text = serializeSections(next);
    if (text.length > DESCRIPTION_MAX) return; // vượt giới hạn thì không nhận thêm chữ
    setBlocks(next);
    onChange(text);
  }
  const patch = (i: number, p: Partial<DescSection>) => update(blocks.map((b, j) => (j === i ? { ...b, ...p } : b)));
  function add() {
    const b = make({ title: "", body: "" });
    focusKey.current = b.key;
    update([...blocks, b]);
  }

  const used = serializeSections(blocks).length;
  return (
    <div className={`ad-field ad-sections${error ? " invalid" : ""}`}>
      <span>Mô tả chi tiết</span>
      <small>Chia thành từng khối, mỗi khối một tiêu đề (vd Hướng dẫn sử dụng, Bảo quản). Trong nội dung, dòng bắt đầu bằng "- " là gạch đầu dòng.</small>
      <ol className="ad-section-list">
        {blocks.map((b, i) => (
          <li key={b.key} className="ad-section">
            <div className="ad-section-head">
              <b>Khối {i + 1}</b>
              <div className="ad-section-tools">
                <button type="button" className="ad-icon-btn" aria-label={`Đưa khối ${i + 1} lên`} title="Lên trên" disabled={i === 0} onClick={() => update(moveItem(blocks, i, -1))}>↑</button>
                <button type="button" className="ad-icon-btn" aria-label={`Đưa khối ${i + 1} xuống`} title="Xuống dưới" disabled={i === blocks.length - 1} onClick={() => update(moveItem(blocks, i, 1))}>↓</button>
                <IconButton icon="trash" tone="danger" label={`Xóa khối ${i + 1}`} onClick={() => update(blocks.length > 1 ? blocks.filter((_, j) => j !== i) : [make({ title: "", body: "" })])} />
              </div>
            </div>
            <label className="ad-section-title">
              <span>Tiêu đề</span>
              <input value={b.title} maxLength={SECTION_TITLE_MAX} placeholder={i === 0 ? "Không bắt buộc với đoạn mở đầu" : "Vd Hướng dẫn sử dụng"}
                ref={(el) => { if (el && focusKey.current === b.key) { focusKey.current = null; el.focus(); } }}
                onChange={(e) => patch(i, { title: e.target.value.replace(/\n/g, " ") })} />
            </label>
            <label className="ad-section-body">
              <span>Nội dung</span>
              <textarea rows={4} value={b.body} onChange={(e) => patch(i, { body: e.target.value })} />
            </label>
          </li>
        ))}
      </ol>
      <div className="ad-section-foot">
        <button type="button" className="ad-btn" onClick={add}>+ Thêm khối</button>
        <small className={used > DESCRIPTION_MAX * 0.9 ? "is-warn" : undefined}>{used.toLocaleString("vi-VN")}/{DESCRIPTION_MAX.toLocaleString("vi-VN")} ký tự</small>
      </div>
      {error && <em role="alert">{error}</em>}
    </div>
  );
}
