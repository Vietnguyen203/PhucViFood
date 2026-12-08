import { useState } from "react";
import { appendImages, moveItem } from "../lib/productGallery";
import { MAX_PRODUCT_VIDEOS, isFacebookShareLink, resolveVideo, videoLinkProblem, videoThumb } from "../lib/video";
import { IconButton } from "./icons";
import { Field } from "./ui";

const PROVIDER: Record<string, string> = { youtube: "YouTube", vimeo: "Vimeo", tiktok: "TikTok", facebook: "Facebook" };

/** Tên nguồn video để hiện trên ô khi không có ảnh bìa. */
function sourceLabel(url: string): string {
  const src = resolveVideo(url);
  if (!src) return "Link lỗi";
  if (src.kind === "iframe") return PROVIDER[src.provider];
  return src.kind === "file" ? "Tệp video" : "Mở tab mới";
}

/**
 * Video của sản phẩm, dán ngay trong form sản phẩm (lưu cùng sản phẩm): dán link YouTube, TikTok, Facebook, Vimeo hoặc tệp .mp4;
 * đổi thứ tự bằng ← →, gỡ từng video. Khách thấy ở mục "Video về sản phẩm" trên trang chi tiết.
 */
export function VideoLinksField({ value, onChange, error }: { value: string[]; onChange: (urls: string[]) => void; error?: string }) {
  const [link, setLink] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const full = value.length >= MAX_PRODUCT_VIDEOS;

  function add() {
    const u = link.trim();
    const bad = videoLinkProblem(u);
    if (bad) { setProblem(`Không thêm được: ${bad}`); return; }
    if (value.includes(u)) { setProblem("Video này đã có trong danh sách."); return; }
    onChange(appendImages(value, [u], MAX_PRODUCT_VIDEOS));
    setLink(""); setProblem(null);
  }

  return (
    <div className={`ad-image-field ad-gallery-field${error ? " invalid" : ""}`}>
      <span className="ad-image-label">Video sản phẩm ({value.length}/{MAX_PRODUCT_VIDEOS})</span>
      <div className="ad-gallery-body">
        {value.length > 0 && (
          <ol className="ad-gallery-list">
            {value.map((u, i) => {
              const thumb = videoThumb(u);
              return (
                <li key={u} className={videoLinkProblem(u) ? "invalid" : undefined} title={u}>
                  {thumb ? <img src={thumb} alt={`Video ${i + 1}`} /> : <span className="ad-video-tile">▶<small>{sourceLabel(u)}</small></span>}
                  <div className="ad-gallery-tools">
                    <button type="button" className="ad-icon-btn" aria-label={`Đưa video ${i + 1} sang trái`} title="Sang trái" disabled={i === 0} onClick={() => onChange(moveItem(value, i, -1))}>←</button>
                    <button type="button" className="ad-icon-btn" aria-label={`Đưa video ${i + 1} sang phải`} title="Sang phải" disabled={i === value.length - 1} onClick={() => onChange(moveItem(value, i, 1))}>→</button>
                    <IconButton icon="trash" tone="danger" label={`Gỡ video ${i + 1}`} onClick={() => onChange(value.filter((_, j) => j !== i))} />
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        {!full && (
          <Field label="Dán link video">
            <div className="ad-gallery-link">
              <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Link YouTube, TikTok, Facebook, Vimeo hoặc tệp .mp4"
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
              <button type="button" className="ad-btn" disabled={!link.trim()} onClick={add}>Thêm</button>
            </div>
          </Field>
        )}
        <small className="ad-muted">
          Tối đa {MAX_PRODUCT_VIDEOS} video, hiện ở mục "Video về sản phẩm" trên trang sản phẩm theo thứ tự này (sau đó tới các video gắn sản phẩm ở trang Video).
          {link.trim() && isFacebookShareLink(link) ? " Link chia sẻ rút gọn của Facebook không phát được: mở link trong trình duyệt, đợi chuyển sang dạng facebook.com/reel/... rồi copy link đó." : ""}
        </small>
      </div>
      {(problem || error) && <p className="ad-error" role="alert">{problem ?? error}</p>}
    </div>
  );
}
