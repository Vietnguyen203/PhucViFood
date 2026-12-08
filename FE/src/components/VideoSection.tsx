import { SectionHeading } from "./SectionHeading";
import { useState } from "react";
import { fetchVideos, previewEmbed, resolveVideo, videoThumb, type PublicVideo } from "../lib/video";
import { LIVE, useAsync } from "../lib/useAsync";
import { Marquee } from "./Marquee";
import { ReelViewer } from "./ReelViewer";
import { useMediaQuery } from "./useMediaQuery";

/** Điện thoại (khớp mốc 760px của hàng video trong home.css): video chạy băng chuyền khi có hơn 2 video. */
const MOBILE_QUERY = "(max-width: 760px)";
const MOBILE_RUN_FROM = 3;
/** Màn rộng: hiện 4 ô video; nhiều hơn 4 thì tự chạy băng chuyền. */
const DESKTOP_SLOTS = 4;

/**
 * Dãy thẻ video dọc 9:16 kiểu Reels (dùng ở trang chủ và trang sản phẩm); bấm một thẻ thì mở trình xem toàn màn hình
 * và lướt sang video khác. Ảnh bìa: ảnh admin đặt, ảnh YouTube, khung đầu của tệp video, hoặc khung xem trước
 * (Facebook, TikTok, Vimeo, tắt tự phát).
 * Băng chuyền tự chạy: điện thoại từ 3 video, màn rộng khi nhiều hơn 4 video (thấy 4 ô một lúc).
 * Rê chuột, chạm hoặc focus thì dừng; máy bật giảm chuyển động thì thành hàng cuộn tay.
 */
export function VideoReels({ videos, label, slots = DESKTOP_SLOTS }: { videos: PublicVideo[]; label: string; /** Số ô thấy cùng lúc ở màn rộng (cột hẹp cạnh mô tả dùng 2). */ slots?: number }) {
  const [open, setOpen] = useState<number | null>(null);
  const mobile = useMediaQuery(MOBILE_QUERY);
  const items = videos.filter((v) => resolveVideo(v.videoUrl));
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
  const running = items.length >= (mobile ? MOBILE_RUN_FROM : slots + 1);

  return (
    <>
      {running ? (
        <Marquee as="ul" className="reels-marquee" items={items} getKey={(v) => v.id} render={card} label={label} />
      ) : (
      <div className="reels-wrap">
        <ul className="reels-row" aria-label={label}>
          {items.map((v, i) => <li key={v.id}>{card(v, i)}</li>)}
        </ul>
      </div>
      )}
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
