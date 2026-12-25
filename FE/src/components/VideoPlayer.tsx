import { useEffect, useRef, useState } from "react";
import type { VideoSource } from "../lib/video";

/** Trình phát TikTok đôi khi đứng trắng (hay gặp khi vừa gỡ một trình phát TikTok khác): chưa báo sẵn sàng sau chừng này thì tải lại. */
const TIKTOK_READY_MS = 4000;
const TIKTOK_RETRIES = 2;

/** Khung phát một video đã nhận biết (khung nhúng hoặc tệp), tự phát khi hiện ra. Video dọc (TikTok, Reels) dùng khung đứng. */
/** `portrait`: luôn dùng khung đứng 9:16 (trình xem kiểu Reels), kể cả video ngang (hiện có viền trên dưới). */
export function VideoPlayer({ source, title, portrait: forcePortrait = false }: { source: Extract<VideoSource, { kind: "iframe" | "file" }>; title: string; portrait?: boolean }) {
  const portrait = forcePortrait || (source.kind === "iframe" && source.portrait);
  const frame = useRef<HTMLIFrameElement>(null);
  const [attempt, setAttempt] = useState(0);
  const tiktok = source.kind === "iframe" && source.provider === "tiktok";

  useEffect(() => {
    if (!tiktok || attempt >= TIKTOK_RETRIES) return;
    let ready = false;
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      try { if ((typeof e.data === "string" ? JSON.parse(e.data) : e.data)?.type === "onPlayerReady") ready = true; } catch { /* tin nhắn khác của TikTok */ }
    };
    window.addEventListener("message", onMessage);
    const t = window.setTimeout(() => { if (!ready) setAttempt((a) => a + 1); }, TIKTOK_READY_MS);
    return () => { window.removeEventListener("message", onMessage); window.clearTimeout(t); };
  }, [tiktok, attempt, source.src]);

  return (
    <div className={`video-frame${portrait ? " portrait" : ""}`}>
      {source.kind === "iframe" ? (
        <iframe ref={frame} key={attempt} src={source.src} title={title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
      ) : (
        <video src={source.src} title={title} controls autoPlay playsInline preload="metadata" />
      )}
    </div>
  );
}
