import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ASPECT_OPTIONS, aspectRatio, dragBox, frameSize, initialBox, outputSize, rotatedSize, type AspectKey, type Box, type Handle } from "../lib/imageEdit";
import { MAX_SIDE } from "../lib/imageUpload";

const BOX_H = 320;
/** Khung cắt nhỏ nhất, tính theo px trên màn hình (đổi ra px ảnh theo tỷ lệ hiển thị). */
const MIN_BOX_PX = 32;
/** 4 góc và 4 cạnh kéo được của khung cắt. */
const HANDLES: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
/** Ảnh xem trước "trên web" vẽ lại sau khi ngừng kéo chừng này ms, cạnh dài tối đa chừng này px (đủ nét khi thu nhỏ). */
const WEB_PREVIEW_DELAY = 120;
const WEB_PREVIEW_SIDE = 1440;
/** Bề rộng trang giả lập: máy tính và điện thoại. */
const WEB_FRAMES = [{ label: "Máy tính", width: 1440 }, { label: "Điện thoại", width: 375 }] as const;

/** Dựng nội dung ở đúng bề rộng `width` (giao diện landing co giãn theo container) rồi thu nhỏ vừa khung. */
function WebFrame({ label, width, children }: { label: string; width: number; children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ scale: 0, height: 0 });
  useEffect(() => {
    const o = outer.current, i = inner.current;
    if (!o || !i) return;
    const measure = () => { const scale = o.clientWidth / width; setSize({ scale, height: i.offsetHeight * scale }); };
    const ro = new ResizeObserver(measure);
    ro.observe(o); ro.observe(i);
    return () => ro.disconnect();
  }, [width]);
  return (
    <figure className="ad-editor-web-frame">
      <figcaption>{label}</figcaption>
      <div ref={outer} className="ad-editor-web-view" style={{ height: size.height }}>
        <div ref={inner} style={{ width, transform: `scale(${size.scale})`, visibility: size.scale ? "visible" : "hidden" }}>{children}</div>
      </div>
    </figure>
  );
}

/** Vẽ ảnh đã xoay `turns` lần 90° lên một canvas riêng để cắt và xem trước. */
function rotatedCanvas(bitmap: ImageBitmap, turns: number): HTMLCanvasElement {
  const t = ((turns % 4) + 4) % 4;
  const { width, height } = rotatedSize(bitmap.width, bitmap.height, t);
  const c = document.createElement("canvas");
  c.width = width; c.height = height;
  const ctx = c.getContext("2d")!;
  if (t === 1) { ctx.translate(width, 0); ctx.rotate(Math.PI / 2); }
  else if (t === 2) { ctx.translate(width, height); ctx.rotate(Math.PI); }
  else if (t === 3) { ctx.translate(0, height); ctx.rotate(-Math.PI / 2); }
  ctx.drawImage(bitmap, 0, 0);
  return c;
}

/**
 * Trình chỉnh ảnh trước khi tải lên: ảnh hiện nguyên, khung cắt nằm trên ảnh. Kéo trong khung để di chuyển, kéo 4 góc
 * hoặc 4 cạnh để đổi kích thước (tự do, hoặc giữ đúng tỷ lệ đã chọn); phím mũi tên cũng di chuyển khung. Xoay 90°.
 * "Áp dụng" trả về tệp đã cắt; "Dùng nguyên ảnh" (khi cho phép) tải ảnh gốc không chỉnh.
 * `preview`: dựng chỗ ảnh sẽ nằm trên web (vd cả banner) với ảnh đang cắt, hiện ở bề rộng máy tính và điện thoại.
 */
export function ImageEditor({ file, aspect = "free", maxSide = MAX_SIDE, allowSkip, preview, onApply, onSkip, onCancel }: {
  file: File; aspect?: AspectKey; maxSide?: number; allowSkip?: boolean; preview?: (imageUrl: string) => ReactNode;
  onApply: (edited: File) => void; onSkip: () => void; onCancel: () => void;
}) {
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [turns, setTurns] = useState(0);
  const [aspectKey, setAspectKey] = useState<AspectKey>(aspect);
  const [box, setBox] = useState<Box>({ x: 0, y: 0, w: 1, h: 1 });
  const [boxW] = useState(() => Math.max(240, Math.min(520, window.innerWidth - 72)));
  const canvas = useRef<HTMLCanvasElement>(null);
  // Đang kéo: chỗ kéo, vị trí chuột và khung lúc bắt đầu (tính theo tổng quãng kéo để khung không trôi khi chạm mép).
  const drag = useRef<{ handle: Handle; x: number; y: number; start: Box } | null>(null);

  useEffect(() => {
    let alive = true;
    let made: ImageBitmap | null = null;
    createImageBitmap(file, { imageOrientation: "from-image" }).then((b) => { made = b; if (alive) setBitmap(b); else b.close(); }).catch(() => alive && setLoadError("Không đọc được ảnh này, vui lòng chọn ảnh khác."));
    return () => { alive = false; made?.close(); };
  }, [file]);

  // Esc chỉ đóng trình chỉnh ảnh, không đóng luôn biểu mẫu bên dưới (bắt ở pha capture rồi chặn).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopImmediatePropagation(); onCancel(); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onCancel]);

  const source = useMemo(() => (bitmap ? rotatedCanvas(bitmap, turns) : null), [bitmap, turns]);
  const W = source?.width ?? 1;
  const H = source?.height ?? 1;
  const ratio = aspectRatio(aspectKey, W, H);
  const frame = frameSize(W / H, boxW, BOX_H);
  const scale = frame.width / W; // px màn hình trên mỗi px ảnh
  const rect = box;

  // Đổi ảnh gốc, xoay hoặc đổi tỷ lệ thì đặt lại khung: lớn nhất đúng tỷ lệ, nằm giữa.
  useEffect(() => { if (source) setBox(initialBox(source.width, source.height, aspectRatio(aspectKey, source.width, source.height))); }, [source, aspectKey]);

  useEffect(() => {
    const c = canvas.current;
    if (!c || !source) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(frame.width * dpr); c.height = Math.round(frame.height * dpr);
    const ctx = c.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, c.width, c.height);
  }, [source, frame.width, frame.height]);

  // Ảnh đang cắt cho phần xem trước trên web: vẽ lại khi ngừng kéo một chút, thu hồi URL cũ.
  const [webUrl, setWebUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!preview || !source) return;
    let url: string | null = null;
    const t = window.setTimeout(() => {
      const size = outputSize(rect, WEB_PREVIEW_SIDE);
      const c = document.createElement("canvas");
      c.width = size.width; c.height = size.height;
      const ctx = c.getContext("2d")!;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(source, rect.x, rect.y, rect.w, rect.h, 0, 0, size.width, size.height);
      c.toBlob((b) => { if (b) { url = URL.createObjectURL(b); setWebUrl(url); } }, "image/jpeg", 0.85);
    }, WEB_PREVIEW_DELAY);
    return () => { window.clearTimeout(t); if (url) window.setTimeout(() => URL.revokeObjectURL(url!), 1000); };
  }, [preview, source, rect.x, rect.y, rect.w, rect.h]);

  function onDown(e: React.PointerEvent) {
    const handle = (e.target as HTMLElement).dataset.handle as Handle | undefined;
    if (!handle) return;
    e.preventDefault();
    drag.current = { handle, x: e.clientX, y: e.clientY, start: box };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function onMove(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    setBox(dragBox(d.start, d.handle, (e.clientX - d.x) / scale, (e.clientY - d.y) / scale, W, H, ratio, MIN_BOX_PX / scale));
  }
  /** Phím mũi tên di chuyển khung (giữ Shift: bước dài hơn). */
  function onKeyDown(e: React.KeyboardEvent) {
    const step = (e.shiftKey ? 20 : 2) / scale;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    setBox((b) => dragBox(b, "move", d[0], d[1], W, H, ratio, MIN_BOX_PX / scale));
  }

  async function apply() {
    if (!source) return;
    const size = outputSize(rect, maxSide);
    const out = document.createElement("canvas");
    out.width = size.width; out.height = size.height;
    const ctx = out.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, rect.x, rect.y, rect.w, rect.h, 0, 0, size.width, size.height);
    let blob = await new Promise<Blob | null>((r) => out.toBlob(r, "image/webp", 0.92));
    if (!blob || blob.type !== "image/webp") { // trình duyệt không xuất được WebP: JPEG nền trắng
      ctx.globalCompositeOperation = "destination-over"; ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, size.width, size.height);
      blob = await new Promise<Blob | null>((r) => out.toBlob(r, "image/jpeg", 0.9));
    }
    if (!blob) { setLoadError("Không xuất được ảnh, vui lòng thử lại."); return; }
    onApply(new File([blob], blob.type === "image/webp" ? "anh.webp" : "anh.jpg", { type: blob.type }));
  }

  return createPortal(
    <div className="ad-overlay ad-editor-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className={`ad-modal ad-editor${preview ? " has-web" : ""}`} role="dialog" aria-modal="true" aria-label="Chỉnh ảnh">
        <header><h2>Chỉnh ảnh</h2><button type="button" className="ad-x" aria-label="Đóng" onClick={onCancel}>×</button></header>
        <div className="ad-modal-body">
          {loadError ? <p className="ad-error" role="alert">{loadError}</p> : !source ? <p className="ad-muted">Đang mở ảnh...</p> : (
            <>
              <div className="ad-editor-aspects" role="group" aria-label="Tỷ lệ khung">
                {ASPECT_OPTIONS.map((o) => (
                  <button key={o.key} type="button" className={aspectKey === o.key ? "active" : ""} aria-pressed={aspectKey === o.key} onClick={() => setAspectKey(o.key)}>{o.label}</button>
                ))}
              </div>
              <div className="ad-editor-stage" style={{ height: BOX_H }}>
                <div className="ad-editor-frame" style={{ width: frame.width, height: frame.height }} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)}>
                  <canvas ref={canvas} style={{ width: frame.width, height: frame.height }} aria-hidden="true" />
                  <div className="ad-crop-box" data-handle="move" tabIndex={0} role="group" aria-label="Khung cắt: kéo để di chuyển, kéo góc hoặc cạnh để đổi kích thước, phím mũi tên để di chuyển"
                    onKeyDown={onKeyDown} style={{ left: box.x * scale, top: box.y * scale, width: box.w * scale, height: box.h * scale }}>
                    <i aria-hidden="true" />
                    {HANDLES.map((h) => <span key={h} className="ad-crop-handle" data-handle={h} aria-hidden="true" />)}
                  </div>
                </div>
              </div>
              <div className="ad-editor-tools">
                <span className="ad-muted ad-editor-size" aria-live="polite">{Math.round(box.w)} × {Math.round(box.h)} px</span>
                <button type="button" className="ad-btn" onClick={() => setTurns((t) => t - 1)} aria-label="Xoay trái 90 độ">↺ Xoay trái</button>
                <button type="button" className="ad-btn" onClick={() => setTurns((t) => t + 1)} aria-label="Xoay phải 90 độ">↻ Xoay phải</button>
                <button type="button" className="ad-btn" onClick={() => { setTurns(0); setAspectKey(aspect); if (bitmap) setBox(initialBox(bitmap.width, bitmap.height, aspectRatio(aspect, bitmap.width, bitmap.height))); }}>Đặt lại</button>
              </div>
              {preview && webUrl && (
                <div className="ad-editor-web">
                  {WEB_FRAMES.map((f) => <WebFrame key={f.width} label={f.label} width={f.width}>{preview(webUrl)}</WebFrame>)}
                </div>
              )}
            </>
          )}
          <div className="ad-form-actions">
            <button type="button" className="ad-btn" onClick={onCancel}>Hủy</button>
            {allowSkip && <button type="button" className="ad-btn" onClick={onSkip}>Dùng nguyên ảnh</button>}
            <button type="button" className="ad-btn primary" onClick={() => void apply()} disabled={!source}>Áp dụng</button>
          </div>
        </div>
      </div>
    </div>,
    document.querySelector(".ad-shell") ?? document.body, // biến màu của trang quản trị nằm ở .ad-shell
  );
}
