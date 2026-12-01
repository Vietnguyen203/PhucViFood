import type { VideoSource } from "../lib/video";

/** Khung phát một video đã nhận biết (khung nhúng hoặc tệp), tự phát khi hiện ra. Video dọc (TikTok, Reels) dùng khung đứng. */
/** `portrait`: luôn dùng khung đứng 9:16 (trình xem kiểu Reels), kể cả video ngang (hiện có viền trên dưới). */
export function VideoPlayer({ source, title, portrait: forcePortrait = false }: { source: Extract<VideoSource, { kind: "iframe" | "file" }>; title: string; portrait?: boolean }) {
  const portrait = forcePortrait || (source.kind === "iframe" && source.portrait);
  return (
    <div className={`video-frame${portrait ? " portrait" : ""}`}>
      {source.kind === "iframe" ? (
        <iframe src={source.src} title={title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
      ) : (
        <video src={source.src} title={title} controls autoPlay playsInline preload="metadata" />
      )}
    </div>
  );
}
