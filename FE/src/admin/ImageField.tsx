import { useEffect, useRef, useState, type ReactNode } from "react";
import { describeError } from "../lib/api";
import { importErrorText, importImage, isExternalImage } from "../lib/imageImport";
import type { AspectKey } from "../lib/imageEdit";
import { ACCEPTED_TYPES, fileProblem, lowResWarning, prepareImage } from "../lib/imageUpload";
import { useAdmin } from "./AdminContext";
import { ImageEditor } from "./ImageEditor";
import { Field } from "./ui";

/** Ảnh: chọn tệp từ máy (mở trình chỉnh ảnh để cắt, xoay, phóng to; tự thu nhỏ và nén rồi tải lên), hoặc dán đường dẫn ảnh. Có xem trước và nút "Chỉnh ảnh" cho ảnh đã có. */
export function ImageField({ value, onChange, error, label = "Ảnh sản phẩm", maxSide, hint, aspect, preview }: { value: string; onChange: (url: string) => void; error?: string; label?: string; maxSide?: number; hint?: string; /** Tỷ lệ khung cắt mặc định của trình chỉnh ảnh. */ aspect?: AspectKey; /** Dựng chỗ ảnh nằm trên web để xem trước trong trình chỉnh ảnh. */ preview?: (imageUrl: string) => ReactNode }) {
  const { adm } = useAdmin();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [broken, setBroken] = useState(false);
  const [lowRes, setLowRes] = useState<string | null>(null);
  const [asLink, setAsLink] = useState(false);
  const [editing, setEditing] = useState<{ file: File; fresh: boolean } | null>(null);
  useEffect(() => { setBroken(false); setLowRes(null); }, [value]);

  /** Chọn tệp: kiểm tra rồi mở trình chỉnh ảnh (chưa tải lên). */
  function pick(file: File | undefined) {
    if (!file) return;
    const bad = fileProblem(file);
    setProblem(bad);
    if (!bad) setEditing({ file, fresh: true });
    if (input.current) input.current.value = ""; // cho phép chọn lại đúng tệp đó
  }

  /** Mở ảnh đang dùng để chỉnh (tải về trình duyệt; ảnh từ đường dẫn ngoài thường bị chặn). */
  async function editCurrent() {
    setBusy(true); setProblem(null);
    try {
      const r = await fetch(value, { credentials: "omit" });
      const blob = await r.blob();
      if (!r.ok || !blob.type.startsWith("image/")) throw new Error("not image");
      setEditing({ file: new File([blob], "anh", { type: blob.type }), fresh: false });
    } catch {
      setProblem("Không mở được ảnh này để chỉnh (ảnh từ đường dẫn ngoài thường không cho phép). Hãy chọn lại ảnh từ máy.");
    } finally {
      setBusy(false);
    }
  }

  async function upload(file: File) {
    setEditing(null);
    setBusy(true); setProblem(null);
    try {
      const blob = await prepareImage(file, maxSide);
      const r = await adm<{ url: string }>("/products/images", { method: "POST", body: blob, timeoutMs: 60_000 });
      onChange(r.data.url);
    } catch (e) {
      setProblem(e instanceof Error && !("status" in e) ? e.message : describeError(e));
    } finally {
      setBusy(false);
    }
  }

  /** Ảnh đang là link ngoài: nhờ server tải về lưu trên hệ thống (tránh link hết hạn). */
  async function importCurrent() {
    setBusy(true); setProblem(null);
    try {
      onChange(await importImage(adm, value));
      setAsLink(false);
    } catch (e) {
      setProblem(`Không tải được ảnh từ link: ${importErrorText(e)}. Có thể tải ảnh về máy rồi bấm "${value ? "Đổi ảnh" : "Chọn ảnh từ máy"}".`);
    } finally {
      setBusy(false);
    }
  }

  const has = value.trim() !== "";
  const external = has && isExternalImage(value);
  return (
    <div className={`ad-image-field${error ? " invalid" : ""}`}>
      <span className="ad-image-label">{label}</span>
      <div className="ad-image-body">
        <div className="ad-image-box">
          {has && !broken
            ? <img src={value} alt="Ảnh sản phẩm" onError={() => setBroken(true)} onLoad={(e) => setLowRes(lowResWarning({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight }, maxSide))} />
            : <span>{busy ? "Đang tải..." : broken ? "Không tải được ảnh" : "Chưa có ảnh"}</span>}
        </div>
        <div className="ad-image-actions">
          <input ref={input} type="file" accept={ACCEPTED_TYPES.join(",") + ",image/*"} hidden onChange={(e) => pick(e.target.files?.[0])} />
          <div className="ad-row-actions" style={{ justifyContent: "flex-start" }}>
            <button type="button" className="ad-btn" disabled={busy} onClick={() => input.current?.click()}>{busy ? "Đang tải lên..." : has ? "Đổi ảnh" : "Chọn ảnh từ máy"}</button>
            {has && <button type="button" className="ad-btn" disabled={busy} onClick={() => void editCurrent()}>Chỉnh ảnh</button>}
            {external && <button type="button" className="ad-btn" disabled={busy} onClick={() => void importCurrent()} title="Tải ảnh từ link về lưu trên hệ thống, tránh link hết hạn">Lưu ảnh về hệ thống</button>}
            {has && <button type="button" className="ad-btn" disabled={busy} onClick={() => onChange("")}>Gỡ ảnh</button>}
          </div>
          <small className="ad-muted">{hint ?? "PNG, JPEG hoặc WebP. Ảnh lớn được tự thu nhỏ trước khi tải lên."}{external ? " Ảnh này đang là link ngoài, có thể hết hạn: bấm \"Lưu ảnh về hệ thống\"." : ""}</small>
          <button type="button" className="ad-link" onClick={() => setAsLink((v) => !v)}>{asLink ? "Ẩn ô đường dẫn" : "Hoặc dán đường dẫn ảnh"}</button>
          {asLink && (
            <Field label="Đường dẫn ảnh" error={error}>
              <input value={value} onChange={(e) => onChange(e.target.value)} placeholder="https://..." />
            </Field>
          )}
        </div>
      </div>
      {lowRes && has && !broken && <p className="ad-warn" role="status">{lowRes}</p>}
      {(problem || (error && !asLink)) && <p className="ad-error" role="alert">{problem ?? error}</p>}
      {editing && <ImageEditor file={editing.file} aspect={aspect} maxSide={maxSide} preview={preview} allowSkip={editing.fresh} onApply={(f) => void upload(f)} onSkip={() => void upload(editing.file)} onCancel={() => setEditing(null)} />}
    </div>
  );
}
