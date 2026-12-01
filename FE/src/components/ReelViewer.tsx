import { useEffect, useRef, useState } from "react";
import { stepIndex, swipeStep, wheelStep } from "../lib/reels";
import { playableVideo, resolveVideo, type PublicVideo } from "../lib/video";
import { VideoPlayer } from "./VideoPlayer";

/**
 * Trình xem toàn màn hình kiểu Reels: khung dọc giữa nền tối, chuyển video bằng nút lên/xuống, phím mũi tên, bánh xe chuột
 * hoặc vuốt (trên nền tối; trong khung video thì khung nhúng tự nhận thao tác). Esc hoặc nút X để đóng.
 */
export function ReelViewer({ items, start, onClose }: { items: PublicVideo[]; start: number; onClose: () => void }) {
  const [index, setIndex] = useState(start);
  const closeRef = useRef<HTMLButtonElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const lastWheel = useRef(0);
  const go = (d: number) => setIndex((i) => stepIndex(i, d, items.length));

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowDown" || e.key === "ArrowRight") { e.preventDefault(); go(1); }
      else if (e.key === "ArrowUp" || e.key === "ArrowLeft") { e.preventDefault(); go(-1); }
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; opener?.focus?.(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose]);

  const cur = items[index];
  const source = playableVideo(cur.videoUrl);
  const link = resolveVideo(cur.videoUrl);

  return (
    <div className="reel-viewer" role="dialog" aria-modal="true" aria-label="Xem video"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      onWheel={(e) => { const s = wheelStep(e.deltaY); const now = Date.now(); if (s && now - lastWheel.current > 650) { lastWheel.current = now; go(s); } }}
      onTouchStart={(e) => { const t = e.touches[0]; touch.current = { x: t.clientX, y: t.clientY }; }}
      onTouchEnd={(e) => { const s = touch.current; const t = e.changedTouches[0]; touch.current = null; if (s) { const d = swipeStep(t.clientX - s.x, t.clientY - s.y); if (d) go(d); } }}>
      <button ref={closeRef} className="reel-close" onClick={onClose} aria-label="Đóng">×</button>
      <div className="reel-stage">
        {source ? (
          <VideoPlayer key={cur.id} source={source} title={cur.title} portrait />
        ) : (
          <div className="video-frame portrait reel-link">
            <a href={link && link.kind === "link" ? link.href : cur.videoUrl} target="_blank" rel="noopener noreferrer">Mở video ở tab mới ↗</a>
          </div>
        )}
      </div>
      {items.length > 1 && (
        <div className="reel-nav">
          <button onClick={() => go(-1)} disabled={index === 0} aria-label="Video trước">▲</button>
          <span aria-live="polite">{index + 1} / {items.length}</span>
          <button onClick={() => go(1)} disabled={index === items.length - 1} aria-label="Video sau">▼</button>
        </div>
      )}
    </div>
  );
}
