import { SectionHeading } from "./SectionHeading";
import { useRef, useState } from "react";
import { fetchVideos, previewEmbed, resolveVideo, videoThumb } from "../lib/video";
import { LIVE, useAsync } from "../lib/useAsync";
import { Marquee } from "./Marquee";
import { ReelViewer } from "./ReelViewer";
import { useMediaQuery } from "./useMediaQuery";

/** Điện thoại (khớp mốc 760px của hàng video trong home.css): video chạy băng chuyền khi có hơn 2 video. */
const MOBILE_QUERY = "(max-width: 760px)";
const MOBILE_RUN_FROM = 3;

/**
 * Mục video trang chủ kiểu Reels: dãy thẻ dọc 9:16 cuộn ngang (vuốt trên điện thoại, nút mũi tên trên máy tính);
 * bấm một thẻ thì mở trình xem toàn màn hình và lướt sang video khác. Ảnh bìa: ảnh admin đặt, ảnh YouTube,
 * khung đầu của tệp video, hoặc khung xem trước (Facebook, TikTok, Vimeo, tắt tự phát). Chưa có video nào thì ẩn cả mục.
 * Điện thoại: dãy thẻ chạy liên tục (băng chuyền), chạm vào thẻ thì dừng và mở trình xem.
 */
export function VideoSection() {
  const { data } = useAsync((signal) => fetchVideos(signal), [], LIVE);
  const [open, setOpen] = useState<number | null>(null);
  const rowRef = useRef<HTMLUListElement>(null);
  const mobile = useMediaQuery(MOBILE_QUERY);
  const items = (data ?? []).filter((v) => resolveVideo(v.videoUrl));
  if (items.length === 0) return null;
  const card = (v: (typeof items)[number], i: number) => {
    const src = resolveVideo(v.videoUrl)!;
    const thumb = videoThumb(v.videoUrl, v.thumbnailUrl);
    const preview = thumb ? null : previewEmbed(v.videoUrl);
    return (
      <button className="reel-card" onClick={() => setOpen(i)} aria-label={`Xem video: ${v.title}`}>
        {thumb ? <img src={thumb} alt="" loading="lazy" />
          : src.kind === "file" ? <video src={`${src.src}#t=0.1`} muted playsInline preload="metadata" aria-hidden="true" tabIndex={-1} />
          : preview ? <iframe className="reel-card-preview" src={preview} title="" aria-hidden="true" tabIndex={-1} loading="lazy" referrerPolicy="strict-origin-when-cross-origin" />
          : <span className="reel-card-blank" aria-hidden="true" />}
        <span className="reel-card-play" aria-hidden="true">▶</span>
      </button>
    );
  };
  const scroll = (dir: number) => rowRef.current?.scrollBy({ left: dir * rowRef.current.clientWidth * 0.8, behavior: "smooth" });

  return (
    <section className="home-section home-reels" id="video" aria-labelledby="video-title">
      <SectionHeading eyebrow="Video" id="video-title" title="Phúc Vị qua từng thước phim" description="Video giới thiệu, chế biến và thưởng thức đặc sản Phúc Vị." />
      {mobile && items.length >= MOBILE_RUN_FROM ? (
        <Marquee as="ul" className="reels-marquee" items={items} getKey={(v) => v.id} render={card} label="Danh sách video" />
      ) : (
      <div className="reels-wrap">
        {items.length > 4 && <button className="reels-arrow prev" onClick={() => scroll(-1)} aria-label="Xem video trước">‹</button>}
        <ul className="reels-row" ref={rowRef}>
          {items.map((v, i) => <li key={v.id}>{card(v, i)}</li>)}
        </ul>
        {items.length > 4 && <button className="reels-arrow next" onClick={() => scroll(1)} aria-label="Xem video sau">›</button>}
      </div>
      )}
      {open !== null && <ReelViewer items={items} start={open} onClose={() => setOpen(null)} />}
    </section>
  );
}
