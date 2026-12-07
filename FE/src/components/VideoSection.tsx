import { SectionHeading } from "./SectionHeading";
import { useRef, useState } from "react";
import { fetchVideos, resolveVideo, videoProviderLabel, videoThumb } from "../lib/video";
import { LIVE, useAsync } from "../lib/useAsync";
import { ReelViewer } from "./ReelViewer";

/**
 * Mục video trang chủ kiểu Reels: dãy thẻ dọc 9:16 cuộn ngang (vuốt trên điện thoại, nút mũi tên trên máy tính);
 * bấm một thẻ thì mở trình xem toàn màn hình và lướt sang video khác. Ảnh bìa: ảnh admin đặt, ảnh YouTube, khung đầu
 * của tệp video; Facebook, TikTok, Vimeo chưa có ảnh bìa thì hiện thẻ màu kèm tên video và nền tảng (không nhúng sẵn
 * khung của họ, bấm mới tải). Chưa có video nào thì ẩn cả mục.
 */
export function VideoSection() {
  const { data } = useAsync((signal) => fetchVideos(signal), [], LIVE);
  const [open, setOpen] = useState<number | null>(null);
  const rowRef = useRef<HTMLUListElement>(null);
  const items = (data ?? []).filter((v) => resolveVideo(v.videoUrl));
  if (items.length === 0) return null;
  const scroll = (dir: number) => rowRef.current?.scrollBy({ left: dir * rowRef.current.clientWidth * 0.8, behavior: "smooth" });

  return (
    <section className="home-section home-reels" id="video" aria-labelledby="video-title">
      <SectionHeading eyebrow="Video" id="video-title" title="Phúc Vị qua từng thước phim" description="Video giới thiệu, chế biến và thưởng thức đặc sản Phúc Vị." />
      <div className="reels-wrap">
        {items.length > 4 && <button className="reels-arrow prev" onClick={() => scroll(-1)} aria-label="Xem video trước">‹</button>}
        <ul className="reels-row" ref={rowRef}>
          {items.map((v, i) => {
            const src = resolveVideo(v.videoUrl)!;
            const thumb = videoThumb(v.videoUrl, v.thumbnailUrl);
            const provider = videoProviderLabel(v.videoUrl);
            return (
              <li key={v.id}>
                <button className="reel-card" onClick={() => setOpen(i)} aria-label={`Xem video: ${v.title}`}>
                  {thumb ? <img src={thumb} alt="" loading="lazy" />
                    : src.kind === "file" ? <video src={`${src.src}#t=0.1`} muted playsInline preload="metadata" aria-hidden="true" tabIndex={-1} />
                    : (
                      <span className="reel-card-blank" aria-hidden="true">
                        {provider && <small>{provider}</small>}
                        <b>{v.title}</b>
                      </span>
                    )}
                  <span className="reel-card-play" aria-hidden="true">▶</span>
                </button>
              </li>
            );
          })}
        </ul>
        {items.length > 4 && <button className="reels-arrow next" onClick={() => scroll(1)} aria-label="Xem video sau">›</button>}
      </div>
      {open !== null && <ReelViewer items={items} start={open} onClose={() => setOpen(null)} />}
    </section>
  );
}
