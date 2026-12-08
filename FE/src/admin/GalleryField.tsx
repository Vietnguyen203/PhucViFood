import { useRef, useState } from "react";
import { describeError } from "../lib/api";
import { importErrorText, importImage, isExternalImage } from "../lib/imageImport";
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

  /** Dán link: server tải ảnh về lưu trên hệ thống (link ảnh Facebook, Google... hay hết hạn), không lưu link gốc. */
  async function addLink() {
    const u = link.trim();
    const bad = imageUrlProblem(u);
    if (bad) { setProblem(`Không thêm được: ${bad}.`); return; }
    setProblem(null);
    setBusy("Đang tải ảnh từ link về...");
    try {
      const saved = await importImage(adm, u);
      onChange(appendImages(value, [saved]));
      setLink("");
    } catch (e) {
      setProblem(`Không tải được ảnh từ link: ${importErrorText(e)}. Có thể tải ảnh về máy rồi bấm "Thêm ảnh từ máy".`);
    } finally {
      setBusy(null);
    }
  }

  /** Ảnh phụ cũ còn là link ngoài: tải lần lượt về hệ thống, thay đúng chỗ (giữ thứ tự). */
  async function importExisting() {
    const targets = value.filter(isExternalImage);
    if (!targets.length) return;
    setProblem(null);
    let urls = value;
    const failed: string[] = [];
    for (let k = 0; k < targets.length; k++) {
      setBusy(`Đang lưu ảnh về hệ thống ${k + 1}/${targets.length}...`);
      const i = urls.indexOf(targets[k]);
      try {
        const saved = await importImage(adm, targets[k]);
        urls = urls.includes(saved) ? urls.filter((_, j) => j !== i) : urls.map((x, j) => (j === i ? saved : x));
        onChange(urls);
      } catch (e) {
        failed.push(`ảnh phụ thứ ${i + 1}: ${importErrorText(e)}`);
      }
    }
    setBusy(null);
    if (failed.length) setProblem(`Không lưu được ${failed.join("; ")}. Hãy gỡ ảnh đó và tải ảnh khác từ máy.`);
  }

  const external = value.filter(isExternalImage).length;

  return (
    <div className={`ad-image-field ad-gallery-field${error ? " invalid" : ""}`}>
      <span className="ad-image-label">Ảnh phụ ({value.length}/{GALLERY_MAX})</span>
      <div className="ad-gallery-body">
        {value.length > 0 && (
          <ol className="ad-gallery-list">
            {value.map((u, i) => (
              <li key={u} className={imageUrlProblem(u) ? "invalid" : undefined} title={imageUrlProblem(u) ?? (isExternalImage(u) ? "Ảnh từ link ngoài, chưa lưu trên hệ thống" : undefined)}>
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
          {external > 0 && (
            <p className="ad-muted">
              {external} ảnh phụ đang là link ngoài (có thể hết hạn, như ảnh Facebook).{" "}
              <button type="button" className="ad-link" disabled={!!busy} onClick={() => void importExisting()}>Lưu {external} ảnh về hệ thống</button>
            </p>
          )}
          <small className="ad-muted">Chọn được nhiều ảnh một lần, tối đa {GALLERY_MAX} ảnh phụ. Khách thấy ảnh chính trước, rồi tới các ảnh này theo thứ tự.</small>
          {!full && (
            <Field label="Hoặc dán đường dẫn ảnh (hệ thống tự tải ảnh về)">
              <div className="ad-gallery-link">
                <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://..." onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (!busy) void addLink(); } }} />
                <button type="button" className="ad-btn" disabled={!link.trim() || !!busy} onClick={() => void addLink()}>Thêm</button>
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
