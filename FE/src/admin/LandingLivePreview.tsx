import { useEffect, useRef, useState, type ReactNode } from "react";
import { PREVIEW_FOCUS, PREVIEW_MESSAGE, type LandingBackground, type LandingBlock, type LandingTheme, type PreviewFocusMessage, type PreviewMessage } from "../lib/landing";

type Device = "desktop" | "phone";
/** Bề rộng giả lập: điện thoại phổ biến và màn máy tính mà cửa hàng thiết kế. */
const DEVICE_WIDTH: Record<Device, number> = { desktop: 1280, phone: 390 };
/** Gõ liên tục thì chờ chừng này (ms) mới cập nhật khung xem trước. */
const UPDATE_DELAY_MS = 300;

/**
 * Xem trước landing page theo nội dung đang sửa (chưa cần lưu). Trang khách chạy trong iframe với bề rộng thật của
 * điện thoại hoặc máy tính rồi thu nhỏ cho vừa khung, nên bố cục đúng như khách thấy.
 */
export function LandingLivePreview({ title, theme, blocks, background, focusIndex, onClose, sidebar }: { title: string; theme: LandingTheme; blocks: LandingBlock[]; background: LandingBackground | null; /** Khối đang sửa: khung xem trước cuộn tới. */ focusIndex: number | null; onClose: () => void; /** Cột bên trái (danh sách kéo thả sắp xếp khối). */ sidebar?: ReactNode }) {
  const [device, setDevice] = useState<Device>("phone");
  const [ready, setReady] = useState(false);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const frame = useRef<HTMLIFrameElement>(null);
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin === window.location.origin && e.source === frame.current?.contentWindow && (e.data as { type?: string } | null)?.type === `${PREVIEW_MESSAGE}-ready`) setReady(true);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const t = window.setTimeout(() => {
      const msg: PreviewMessage = { type: PREVIEW_MESSAGE, title, theme, blocks, background };
      frame.current?.contentWindow?.postMessage(msg, window.location.origin);
    }, UPDATE_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [ready, title, theme, blocks, background]);

  useEffect(() => {
    if (!ready || focusIndex === null) return;
    // Chờ lần cập nhật nội dung (nếu có) hiển thị xong rồi mới cuộn.
    const t = window.setTimeout(() => {
      const msg: PreviewFocusMessage = { type: PREVIEW_FOCUS, index: focusIndex };
      frame.current?.contentWindow?.postMessage(msg, window.location.origin);
    }, UPDATE_DELAY_MS + 200);
    return () => window.clearTimeout(t);
  }, [ready, focusIndex]);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setBox({ w: entry.contentRect.width, h: entry.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const width = DEVICE_WIDTH[device];
  const scale = box.w ? Math.min(1, box.w / width) : 1;
  return (
    <aside className="ad-lp-live" aria-label="Xem trước landing page">
      <div className="ad-lp-live-bar">
        <b>Xem cả trang</b>
        <div className="ad-lp-live-devices" role="group" aria-label="Kích thước màn hình">
          <button type="button" className={`ad-btn small${device === "phone" ? " primary" : ""}`} aria-pressed={device === "phone"} onClick={() => setDevice("phone")}>Điện thoại</button>
          <button type="button" className={`ad-btn small${device === "desktop" ? " primary" : ""}`} aria-pressed={device === "desktop"} onClick={() => setDevice("desktop")}>Máy tính</button>
        </div>
        <button type="button" className="ad-btn small" onClick={onClose}>Đóng</button>
      </div>
      <div className="ad-lp-live-body">
        {sidebar && <div className="ad-lp-live-side">{sidebar}</div>}
        <div className="ad-lp-live-stage" ref={stage}>
          <iframe
            ref={frame} src="/landing-preview" title="Xem trước landing page"
            style={{ width, height: box.h / scale || "100%", transform: `scale(${scale})`, marginLeft: Math.max(0, (box.w - width * scale) / 2) }}
          />
        </div>
      </div>
    </aside>
  );
}
