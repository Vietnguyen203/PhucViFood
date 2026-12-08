import { useRef, useState } from "react";
import { describeError } from "../lib/api";
import { ACCEPTED_TYPES, fileProblem, prepareImage } from "../lib/imageUpload";
import { GALLERY_MAX, appendImages, imageUrlProblem, moveItem } from "../lib/productGallery";
import { useAdmin } from "./AdminContext";
import { IconButton } from "./icons";
import { Field } from "./ui";

/**
 * Ảnh phụ của sản phẩm (ngoài ảnh chính): chọn nhiều tệp một lần (tự thu nhỏ, nén rồi tải lên lần lượt) hoặc dán đường dẫn;
 * đổi thứ tự bằng nút ← →, gỡ từng ảnh. Thứ tự ở đây là thứ tự khách thấy sau ảnh chính.
 */
export function GalleryField({ value, onChange, error }: { value: string[]; onChange: (urls: string[]) => void; error?: string }) {
  const { adm } = useAdmin();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const full = value.length >= GALLERY_MAX;

  async function pick(files: FileList | null) {
    const list = [...(files ?? [])].slice(0, GALLERY_MAX - value.length);
    if (input.current) input.current.value = "";
    if (!list.length) return;
    setProblem(null);
    let urls = value;
    const skipped: string[] = [];
    for (let i = 0; i < list.length; i++) {
      const bad = fileProblem(list[i]);
      if (bad) { skipped.push(`${list[i].name}: ${bad}`); continue; }
      setBusy(`Đang tải lên ${i + 1}/${list.length}...`);
      try {
        const r = await adm<{ url: string }>("/products/images", { method: "POST", body: await prepareImage(list[i]), timeoutMs: 60_000 });
        urls = appendImages(urls, [r.data.url]);
        onChange(urls); // hiện ngay ảnh đã xong, kể cả khi ảnh sau lỗi
      } catch (e) {
        skipped.push(`${list[i].name}: ${e instanceof Error && !("status" in e) ? e.message : describeError(e)}`);
      }
    }
    setBusy(null);
    if (skipped.length) setProblem(`Không tải được: ${skipped.join("; ")}`);
  }

  function addLink() {
    const u = link.trim();
    const bad = imageUrlProblem(u);
    if (bad) { setProblem(`Không thêm được: ${bad}.`); return; }
    onChange(appendImages(value, [u]));
    setLink(""); setProblem(null);
  }

  return (
    <div className={`ad-image-field ad-gallery-field${error ? " invalid" : ""}`}>
      <span className="ad-image-label">Ảnh phụ ({value.length}/{GALLERY_MAX})</span>
      <div className="ad-gallery-body">
        {value.length > 0 && (
          <ol className="ad-gallery-list">
            {value.map((u, i) => (
              <li key={u} className={imageUrlProblem(u) ? "invalid" : undefined} title={imageUrlProblem(u) ?? undefined}>
                <img src={u} alt={`Ảnh phụ ${i + 1}`} />
                <div className="ad-gallery-tools">
                  <button type="button" className="ad-icon-btn" aria-label={`Đưa ảnh ${i + 1} sang trái`} title="Sang trái" disabled={i === 0 || !!busy} onClick={() => onChange(moveItem(value, i, -1))}>←</button>
                  <button type="button" className="ad-icon-btn" aria-label={`Đưa ảnh ${i + 1} sang phải`} title="Sang phải" disabled={i === value.length - 1 || !!busy} onClick={() => onChange(moveItem(value, i, 1))}>→</button>
                  <IconButton icon="trash" tone="danger" label={`Gỡ ảnh ${i + 1}`} disabled={!!busy} onClick={() => onChange(value.filter((_, j) => j !== i))} />
                </div>
              </li>
            ))}
          </ol>
        )}
        <div className="ad-image-actions">
          <input ref={input} type="file" multiple accept={ACCEPTED_TYPES.join(",") + ",image/*"} hidden onChange={(e) => void pick(e.target.files)} />
          <div className="ad-row-actions" style={{ justifyContent: "flex-start" }}>
            <button type="button" className="ad-btn" disabled={!!busy || full} onClick={() => input.current?.click()}>{busy ?? (full ? "Đã đủ ảnh" : "Thêm ảnh từ máy")}</button>
          </div>
          <small className="ad-muted">Chọn được nhiều ảnh một lần, tối đa {GALLERY_MAX} ảnh phụ. Khách thấy ảnh chính trước, rồi tới các ảnh này theo thứ tự.</small>
          {!full && (
            <Field label="Hoặc dán đường dẫn ảnh">
              <div className="ad-gallery-link">
                <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://..." onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addLink(); } }} />
                <button type="button" className="ad-btn" disabled={!link.trim() || !!busy} onClick={addLink}>Thêm</button>
              </div>
            </Field>
          )}
        </div>
      </div>
      {busy && <p className="ad-muted" role="status">{busy}</p>}
      {/* Lỗi khi lưu (vd một ảnh phụ sai) hiện ở cuối ô, không gắn vào ô dán link để khỏi tưởng link đang gõ bị sai. */}
      {(problem || error) && <p className="ad-error" role="alert">{problem ?? error}</p>}
    </div>
  );
}
