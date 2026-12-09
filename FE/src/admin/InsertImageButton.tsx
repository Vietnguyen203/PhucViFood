import { useRef, useState, type RefObject } from "react";
import { describeError } from "../lib/api";
import { imageMarkdown, insertBlock } from "../lib/infoPages";
import { ACCEPTED_TYPES, fileProblem, prepareImage } from "../lib/imageUpload";
import { useAdmin } from "./AdminContext";
import { ImageEditor } from "./ImageEditor";

/** Cạnh dài tối đa của ảnh trong bài (khung chữ bài viết rộng khoảng 760px, gấp đôi cho màn nét). */
const BODY_IMAGE_SIDE = 1600;

/**
 * Nút "Chèn ảnh" dưới ô nội dung: chọn ảnh từ máy → cắt/xoay (hoặc giữ nguyên) → thu nhỏ, tải lên →
 * chèn dòng ![Chú thích ảnh](link) vào đúng chỗ con trỏ, đứng riêng giữa hai đoạn (chữ - ảnh - chữ như bài báo).
 * Sau khi chèn, chữ "Chú thích ảnh" được chọn sẵn để gõ đè chú thích (hoặc xóa đi nếu không cần).
 */
export function InsertImageButton({ textarea, value, onChange, maxLength }: {
  textarea: RefObject<HTMLTextAreaElement | null>; value: string; onChange: (v: string) => void; maxLength: number;
}) {
  const { adm } = useAdmin();
  const input = useRef<HTMLInputElement>(null);
  const caret = useRef<{ start: number; end: number } | null>(null);
  const [editing, setEditing] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  function open() {
    const el = textarea.current;
    // Nhớ chỗ con trỏ trước khi mở hộp chọn tệp. Ô chữ vẫn giữ vị trí con trỏ sau khi mất focus;
    // chưa bấm vào ô lần nào thì con trỏ nằm cuối nội dung, ảnh được chèn cuối bài.
    caret.current = el ? { start: el.selectionStart, end: el.selectionEnd } : { start: value.length, end: value.length };
    input.current?.click();
  }

  function pick(file: File | undefined) {
    if (input.current) input.current.value = "";
    if (!file) return;
    const bad = fileProblem(file);
    setProblem(bad);
    if (!bad) setEditing(file);
  }

  async function upload(file: File) {
    setEditing(null);
    setBusy(true); setProblem(null);
    try {
      const blob = await prepareImage(file, BODY_IMAGE_SIDE);
      const r = await adm<{ url: string }>("/products/images", { method: "POST", body: blob, timeoutMs: 60_000 });
      const placeholder = "Chú thích ảnh";
      const line = imageMarkdown(r.data.url, placeholder);
      // Lấy nội dung mới nhất trong ô (admin có thể gõ tiếp trong lúc ảnh đang tải lên).
      const latest = textarea.current?.value ?? value;
      const at = caret.current ?? { start: latest.length, end: latest.length };
      const next = insertBlock(latest, Math.min(at.start, latest.length), Math.min(at.end, latest.length), line);
      if (next.text.length > maxLength) { setProblem("Nội dung đã gần chạm giới hạn ký tự, không chèn thêm ảnh được."); return; }
      onChange(next.text);
      // Chọn sẵn chữ chú thích để admin gõ đè ngay.
      const captionStart = next.cursor - line.length + 2;
      requestAnimationFrame(() => {
        const el = textarea.current;
        if (!el) return;
        el.focus();
        el.setSelectionRange(captionStart, captionStart + placeholder.length);
      });
    } catch (e) {
      setProblem(e instanceof Error && !("status" in e) ? e.message : describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ad-insert-image">
      <input ref={input} type="file" accept={ACCEPTED_TYPES.join(",") + ",image/*"} hidden onChange={(e) => pick(e.target.files?.[0])} />
      <button type="button" className="ad-btn" disabled={busy} onClick={open}>{busy ? "Đang tải ảnh lên..." : "+ Chèn ảnh vào chỗ con trỏ"}</button>
      <small className="ad-muted">Bấm vào chỗ muốn đặt ảnh trong ô nội dung trước, rồi bấm nút này.</small>
      {problem && <p className="ad-error" role="alert">{problem}</p>}
      {editing && <ImageEditor file={editing} maxSide={BODY_IMAGE_SIDE} allowSkip onApply={(f) => void upload(f)} onSkip={() => void upload(editing)} onCancel={() => setEditing(null)} />}
    </div>
  );
}
