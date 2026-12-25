import { SectionHeading } from "./SectionHeading";
import { useCallback, useEffect, useRef, useState } from "react";
import { SCROLL_EDGE_PX as EDGE, wrapScrollTarget } from "../lib/carousel";
import { fetchVideos, previewEmbed, resolveVideo, videoThumb, type PublicVideo } from "../lib/video";
import { LIVE, useAsync } from "../lib/useAsync";
import { ReelViewer } from "./ReelViewer";

/**
 * Dãy thẻ video dọc 9:16 kiểu Reels (dùng ở trang chủ và trang sản phẩm): không tự chạy, người xem tự chuyển bằng nút ‹ ›
 * (hiện khi còn video khuất), vuốt hoặc cuộn ngang; mỗi lần bấm chuyển một trang thẻ. Hết hàng mà bấm tiếp thì quay vòng:
 * ở cuối bấm › về đầu, ở đầu bấm ‹ sang cuối.
 * Bấm một thẻ thì mở trình xem toàn màn hình và lướt sang video khác. Ảnh bìa: ảnh admin đặt, ảnh YouTube,
 * khung đầu của tệp video, hoặc khung xem trước (Facebook, TikTok, Vimeo, tắt tự phát).
 */
export function VideoReels({ videos, label }: { videos: PublicVideo[]; label: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const row = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });
  const items = videos.filter((v) => resolveVideo(v.videoUrl));

  const measure = useCallback(() => {
    const el = row.current;
    if (!el) return;
    const start = el.scrollLeft <= EDGE;
    const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - EDGE;
    setEdges((e) => (e.start === start && e.end === end ? e : { start, end }));
  }, []);
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    ro?.observe(el);
    return () => { el.removeEventListener("scroll", measure); ro?.disconnect(); };
  }, [measure, items.length]);

  if (items.length === 0) return null;
  const scroll = (dir: -1 | 1) => {
    const el = row.current;
    if (!el) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: wrapScrollTarget(el, dir), behavior: reduce ? "auto" : "smooth" });
  };
  const card = (v: (typeof items)[number], i: number) => {
    const src = resolveVideo(v.videoUrl)!;
    const thumb = videoThumb(v.videoUrl, v.thumbnailUrl);
    // TikTok chỉ cho một trình phát chạy: thẻ TikTok đang phát lặp làm trình xem đứng ở "Đang tải", nên gỡ khi trình xem mở.
    const preview = thumb || (open !== null && src.kind === "iframe" && src.provider === "tiktok") ? null : previewEmbed(v.videoUrl);
    return (
      <button className="reel-card" onClick={() => setOpen(i)} aria-label={`Xem video: ${v.title}`}>
        {thumb ? <img src={thumb} alt="" loading="lazy" />
          : src.kind === "file" ? <video src={`${src.src}#t=0.1`} muted playsInline preload="metadata" aria-hidden="true" tabIndex={-1} />
          : preview ? <iframe className="reel-card-preview" src={preview} title="" allow="autoplay; encrypted-media" aria-hidden="true" tabIndex={-1} loading="lazy" referrerPolicy="strict-origin-when-cross-origin" />
          : <span className="reel-card-blank" aria-hidden="true" />}
        <span className="reel-card-play" aria-hidden="true">▶</span>
      </button>
    );
  };
  const scrollable = !(edges.start && edges.end);

  return (
    <>
      <div className="reels-wrap">
        {scrollable && <button type="button" className="reels-arrow prev" onClick={() => scroll(-1)} aria-label={edges.start ? "Xem các video cuối" : "Xem video trước"}>‹</button>}
        <ul className="reels-row" ref={row} aria-label={label}>
          {items.map((v, i) => <li key={v.id}>{card(v, i)}</li>)}
        </ul>
        {scrollable && <button type="button" className="reels-arrow next" onClick={() => scroll(1)} aria-label={edges.end ? "Quay lại video đầu" : "Xem video sau"}>›</button>}
      </div>
      {open !== null && <ReelViewer items={items} start={open} onClose={() => setOpen(null)} />}
    </>
  );
}

/** Mục video trang chủ. Chưa có video nào thì ẩn cả mục. */
export function VideoSection() {
  const { data } = useAsync((signal) => fetchVideos(signal), [], LIVE);
  if (!(data ?? []).some((v) => resolveVideo(v.videoUrl))) return null;
  return (
    <section className="home-section home-reels" id="video" aria-labelledby="video-title">
      <SectionHeading eyebrow="Video" id="video-title" title="Phúc Vị qua từng thước phim" description="Video giới thiệu, chế biến và thưởng thức đặc sản Phúc Vị." />
      <VideoReels videos={data ?? []} label="Danh sách video" />
    </section>
  );
}
