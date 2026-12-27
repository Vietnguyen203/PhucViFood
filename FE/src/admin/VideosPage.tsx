import { useState } from "react";
import { MAX_VIDEO_PRODUCTS, isFacebookShareLink, resolveVideo, videoThumb } from "../lib/video";
import type { AdminProduct, AdminVideo } from "../lib/admin/types";
import { formatVnd } from "../lib/money";
import { useAdmin } from "./AdminContext";
import { ImageField } from "./ImageField";
import { IconButton } from "./icons";
import { Badge, ConfirmModal, ErrorBox, Field, FormModal, Loading, Pager, useAction, useList } from "./ui";

/** Chọn sản phẩm liên quan: video hiện ở trang chi tiết các sản phẩm được tick (dùng lại giao diện chọn món của combo). */
function VideoProductsField({ value, onChange, error }: { value: string[]; onChange: (ids: string[]) => void; error?: string }) {
  const options = useList<AdminProduct>("/products", { pageSize: 100, sort: "name" });
  const [q, setQ] = useState("");
  const products = options.data?.items ?? [];
  const known = new Set(products.map((p) => p.id));
  const needle = q.trim().toLowerCase();
  const shown = needle ? products.filter((p) => p.name.toLowerCase().includes(needle)) : products;
  const full = value.length >= MAX_VIDEO_PRODUCTS;
  const toggle = (id: string, on: boolean) => onChange(on ? [...value, id] : value.filter((x) => x !== id));
  const row = (id: string, name: string, meta: string) => {
    const on = value.includes(id);
    return (
      <li key={id} className={on ? "is-picked" : undefined}>
        <label>
          <input type="checkbox" checked={on} disabled={!on && full} onChange={(e) => toggle(id, e.target.checked)} />
          <span><b>{name}</b><small>{meta}</small></span>
        </label>
      </li>
    );
  };
  return (
    <fieldset className="ad-combo">
      <legend>Sản phẩm liên quan <span className="ad-muted">(đã chọn {value.length}/{MAX_VIDEO_PRODUCTS})</span></legend>
      <p className="ad-muted" style={{ margin: 0 }}>Video hiện ở mục "Video về sản phẩm" trên trang chi tiết các sản phẩm được chọn. Không chọn thì video chỉ dùng cho trang chủ.</p>
      <input className="ad-combo-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm sản phẩm theo tên..." aria-label="Tìm sản phẩm liên quan" />
      {options.error ? <ErrorBox error={options.error} onRetry={options.reload} />
        : options.loading && !options.data ? <p className="ad-muted">Đang tải danh sách sản phẩm...</p>
        : (
          <ul className="ad-combo-list">
            {value.filter((id) => !known.has(id)).map((id) => row(id, "Sản phẩm đã xóa hoặc không có trong danh sách", "Bỏ tick để gỡ"))}
            {shown.map((p) => row(p.id, p.name, [p.unit, formatVnd(p.price), p.isVisible ? null : "đang ẩn"].filter(Boolean).join(" · ")))}
            {shown.length === 0 && <li className="ad-muted">{products.length ? "Không có sản phẩm khớp tên này." : "Chưa có sản phẩm nào."}</li>}
          </ul>
        )}
      {error && <p className="ad-error" role="alert">{error}</p>}
    </fieldset>
  );
}

function VideoForm({ video, onClose, onSaved }: { video?: AdminVideo; onClose: () => void; onSaved: () => void }) {
  const { adm, notify } = useAdmin();
  const [f, setF] = useState({ title: video?.title ?? "", videoUrl: video?.videoUrl ?? "", thumbnailUrl: video?.thumbnailUrl ?? "", sortOrder: String(video?.sortOrder ?? 0), isActive: video?.isActive ?? true, productIds: video?.productIds ?? [], showOnHome: video?.showOnHome ?? true });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const src = resolveVideo(f.videoUrl);
  const thumb = videoThumb(f.videoUrl, f.thumbnailUrl.trim());
  return (
    <FormModal title={video ? "Sửa video" : "Thêm video"} wide onClose={onClose}
      onSubmit={async () => {
        const body = { title: f.title.trim(), videoUrl: f.videoUrl.trim(), thumbnailUrl: f.thumbnailUrl.trim() || null, sortOrder: Number(f.sortOrder || 0), isActive: f.isActive, productIds: f.productIds, showOnHome: f.showOnHome };
        if (video) await adm(`/videos/${video.id}`, { method: "PATCH", body });
        else await adm("/videos", { method: "POST", body });
        notify("Đã lưu");
        onSaved();
      }}>
      {(err) => (
        <>
          <div className="ad-grid2 ad-form-balanced">
            <Field label="Tiêu đề *" error={err.title}><input value={f.title} onChange={(e) => set("title", e.target.value)} maxLength={100} autoFocus /></Field>
            <Field label="Thứ tự (nhỏ hiện trước)" error={err.sortOrder}><input value={f.sortOrder} onChange={(e) => set("sortOrder", e.target.value)} inputMode="numeric" /></Field>
          </div>
          <Field label="Link video *" error={err.videoUrl}>
            <input value={f.videoUrl} onChange={(e) => set("videoUrl", e.target.value)} placeholder="Link YouTube, Vimeo, TikTok, Facebook hoặc tệp .mp4" maxLength={2000} />
          </Field>
          <p className="ad-muted">
            {!f.videoUrl.trim() ? "Dán link video bất kỳ. YouTube, Vimeo, TikTok, Facebook và tệp .mp4/.webm phát ngay trên trang chủ."
              : !src ? "Link chưa hợp lệ (cần bắt đầu bằng http:// hoặc https://)."
              : isFacebookShareLink(f.videoUrl) ? "Link chia sẻ rút gọn của Facebook không phát được trên trang chủ. Mở link này trong trình duyệt, đợi nó chuyển sang dạng facebook.com/reel/... (hoặc .../videos/...), rồi copy link đó dán vào đây."
              : src.kind === "link" ? "Link này không nhúng được: khách bấm sẽ mở ở tab mới."
              : src.kind === "file" ? "Tệp video: phát ngay trên trang chủ. Nên đặt thêm ảnh bìa bên dưới."
              : `Nhận ra ${src.provider === "youtube" ? "YouTube" : src.provider === "vimeo" ? "Vimeo" : src.provider === "tiktok" ? "TikTok" : "Facebook"}: phát ngay trên trang chủ.${src.provider === "youtube" ? "" : " Nên đặt thêm ảnh bìa bên dưới."}`}
          </p>
          <ImageField label="Ảnh bìa (tùy chọn)" value={f.thumbnailUrl} onChange={(v) => set("thumbnailUrl", v)} error={err.thumbnailUrl} maxSide={1280} aspect="9:16" hint="Ảnh dọc 9:16, hiện trên thẻ video ở trang chủ. YouTube tự có ảnh bìa; Facebook, TikTok, tệp video nên đặt ảnh bìa để thẻ không bị trống." />
          {!f.thumbnailUrl.trim() && thumb && <img className="ad-video-preview" src={thumb} alt="Ảnh bìa video" />}
          <VideoProductsField value={f.productIds} onChange={(v) => set("productIds", v)} error={err.productIds} />
          <label className="ad-check ad-switch"><input type="checkbox" role="switch" checked={f.showOnHome} onChange={(e) => set("showOnHome", e.target.checked)} /> Hiện ở mục video trang chủ</label>
          <label className="ad-check ad-switch"><input type="checkbox" role="switch" checked={f.isActive} onChange={(e) => set("isActive", e.target.checked)} /> Đang bật (tắt thì ẩn ở mọi nơi)</label>
        </>
      )}
    </FormModal>
  );
}

/** Quản lý video: mục video trang chủ (tối đa 12 video) và video về từng sản phẩm (trang chi tiết, tối đa 8 video mỗi sản phẩm). */
export default function VideosPage() {
  const { adm } = useAdmin();
  const [page, setPage] = useState(1);
  const list = useList<AdminVideo>("/videos", { page, pageSize: 20, sort: "sortOrder" });
  const [edit, setEdit] = useState<AdminVideo | "new" | null>(null);
  const [del, setDel] = useState<AdminVideo | null>(null);
  const act = useAction(list.reload);
  const items = list.data?.items ?? [];

  return (
    <>
      <div className="ad-head">
        <h1>Video</h1>
        <button className="ad-btn primary" onClick={() => setEdit("new")}>+ Thêm video</button>
      </div>
      <p className="ad-muted">Dán link video (YouTube, Vimeo, TikTok, Facebook hoặc tệp .mp4); khách bấm vào ảnh bìa để xem ngay. Video bật "Hiện ở mục video trang chủ" nằm ở trang chủ (4 ô, nhiều hơn thì tự chạy); video có chọn sản phẩm liên quan hiện thêm ở trang chi tiết các sản phẩm đó. Không có video nào thì mục tương ứng tự ẩn.</p>
      <ErrorBox error={list.error} onRetry={list.reload} />
      <Loading loading={list.loading && !list.data} empty={!list.loading && !list.error && items.length === 0} />
      {items.length > 0 && (
        <div className="ad-table-wrap">
          <table className="ad-table">
            <thead><tr><th></th><th>Tiêu đề</th><th>Link</th><th>Hiện ở</th><th className="num">Thứ tự</th><th>Trạng thái</th><th></th></tr></thead>
            <tbody>
              {items.map((v) => {
                const t = videoThumb(v.videoUrl, v.thumbnailUrl);
                return (
                  <tr key={v.id}>
                    <td>{t && <img className="ad-video-thumb" src={t} alt="" />}</td>
                    <td><b>{v.title}</b></td>
                    <td className="ad-muted">{v.videoUrl}</td>
                    <td>{[v.showOnHome ? "Trang chủ" : null, v.productIds.length ? `${v.productIds.length} sản phẩm` : null].filter(Boolean).join(" · ") || <span className="ad-muted">Chưa hiện ở đâu</span>}</td>
                    <td className="num">{v.sortOrder}</td>
                    <td>{v.isActive ? <Badge tone="green">Đang hiện</Badge> : <Badge>Đã tắt</Badge>}</td>
                    <td className="actions">
                      <div className="ad-row-actions">
                        <IconButton icon="edit" label="Sửa" onClick={() => setEdit(v)} />
                        <IconButton icon={v.isActive ? "eyeOff" : "eye"} label={v.isActive ? "Tắt" : "Bật"} disabled={act.busy} onClick={() => void act.run(() => adm(`/videos/${v.id}`, { method: "PATCH", body: { isActive: !v.isActive } }), v.isActive ? "Đã tắt" : "Đã bật")} />
                        <IconButton icon="trash" label="Xóa" tone="danger" onClick={() => setDel(v)} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pager meta={list.data?.meta} onPage={setPage} />
      {edit && <VideoForm video={edit === "new" ? undefined : edit} onClose={() => setEdit(null)} onSaved={list.reload} />}
      {del && (
        <ConfirmModal title={`Xóa: ${del.title}`} danger confirmLabel="Xóa" onClose={() => setDel(null)}
          message="Video bị xóa hẳn khỏi trang chủ. Nếu chỉ muốn tạm ẩn, hãy dùng nút Tắt."
          onConfirm={async () => { await adm(`/videos/${del.id}`, { method: "DELETE" }); list.reload(); }} />
      )}
    </>
  );
}
