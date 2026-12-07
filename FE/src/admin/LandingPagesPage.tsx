import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import type { AdminLandingPage } from "../lib/admin/types";
import { duplicateBody } from "../lib/landing";
import { resetStoreSettings } from "../lib/stockTracking";
import { useAdmin } from "./AdminContext";
import { AdIcon, IconButton } from "./icons";
import { Badge, ConfirmModal, ErrorBox, fmtDateTime, Loading, Pager, useAction, useList } from "./ui";

/** Danh sách landing page (trang chiến dịch). Sửa nội dung ở trang ghép khối /admin/landing-pages/:id. */
export default function LandingPagesPage() {
  const { adm } = useAdmin();
  const [page, setPage] = useState(1);
  const list = useList<AdminLandingPage>("/landing-pages", { page, pageSize: 20, sort: "-createdAt" });
  const [del, setDel] = useState<AdminLandingPage | null>(null);
  const act = useAction(list.reload);
  const navigate = useNavigate();
  const [copying, setCopying] = useState<AdminLandingPage | null>(null);
  const items = list.data?.items ?? [];
  // Trang gắn ở mục "Sự kiện" trên menu cửa hàng (undefined: đang tải hoặc lỗi).
  const [eventNavId, setEventNavId] = useState<string | null | undefined>(undefined);
  const [navKey, setNavKey] = useState(0);
  useEffect(() => {
    let live = true;
    adm<{ landingPageId: string | null }>("/landing-pages/event-nav").then((r) => { if (live) setEventNavId(r.data.landingPageId); }, () => { if (live) setEventNavId(undefined); });
    return () => { live = false; };
  }, [adm, navKey]);
  const setEventNav = (id: string | null) => void act.run(async () => {
    await adm("/landing-pages/event-nav", { method: "PUT", body: { landingPageId: id } });
    resetStoreSettings();
    setNavKey((k) => k + 1);
  }, id ? "Đã gắn lên menu Sự kiện" : "Đã bỏ khỏi menu Sự kiện");
  const pinned = items.find((p) => p.id === eventNavId);

  return (
    <>
      <div className="ad-head">
        <h1>Landing page</h1>
        <Link className="ad-btn primary" to="/admin/landing-pages/new">+ Tạo trang</Link>
      </div>
      <p className="ad-muted">Trang chiến dịch (Tết, Noel, quà doanh nghiệp...) ghép từ các khối. Muốn khách thấy, gắn trang lên mục Sự kiện trên menu, hoặc đặt link trang ở banner, ô tròn trang chủ.</p>
      <p className="ad-muted" role="status">
        Mục <b>Sự kiện</b> trên menu cửa hàng: {eventNavId === undefined ? "…" : !eventNavId ? "chưa gắn trang nào nên menu đang ẩn mục này." : pinned
          ? <>mở trang <b>{pinned.title}</b>{pinned.isPublished ? "." : " (đang là bản nháp nên menu vẫn ẩn; bật hiển thị để khách thấy)."}</>
          : "đang gắn một trang không có ở trang danh sách này (có thể đã bị xóa, khi đó menu ẩn mục này)."}
        {" "}Bấm "Gắn lên menu" ở trang muốn dùng.
      </p>
      <ErrorBox error={list.error} onRetry={list.reload} />
      <Loading loading={list.loading && !list.data} empty={!list.loading && !list.error && items.length === 0} />
      {items.length > 0 && (
        <div className="ad-table-wrap">
          <table className="ad-table">
            <thead><tr><th>Trang</th><th>Số khối</th><th>Sửa lần cuối</th><th>Trạng thái</th><th></th></tr></thead>
            <tbody>
              {items.map((p) => (
                <tr key={p.id}>
                  <td><Link to={`/admin/landing-pages/${p.id}`}><b>{p.title}</b></Link><div className="ad-muted">/landing/{p.slug}</div></td>
                  <td>{p.blocks.length}</td>
                  <td>{fmtDateTime(p.updatedAt)}</td>
                  <td>
                    {p.isPublished ? <Badge tone="green">Đang hiện</Badge> : <Badge>Bản nháp</Badge>}
                    {p.id === eventNavId && <> <Badge tone="blue">Menu Sự kiện</Badge></>}
                  </td>
                  <td className="actions">
                    <div className="ad-row-actions">
                      {p.id === eventNavId
                        ? <button type="button" className="ad-btn small" disabled={act.busy} onClick={() => setEventNav(null)}>Bỏ khỏi menu</button>
                        : <button type="button" className="ad-btn small" disabled={act.busy || eventNavId === undefined} onClick={() => setEventNav(p.id)}>Gắn lên menu</button>}
                      <Link className="ad-icon-btn" to={`/admin/landing-pages/${p.id}`} title="Sửa" aria-label={`Sửa ${p.title}`}><AdIcon name="edit" /></Link>
                      <IconButton icon={p.isPublished ? "eyeOff" : "eye"} label={p.isPublished ? "Ẩn trang" : "Hiện trang"} disabled={act.busy}
                        onClick={() => void act.run(() => adm(`/landing-pages/${p.id}`, { method: "PATCH", body: { isPublished: !p.isPublished } }), p.isPublished ? "Đã ẩn" : "Đã hiện")} />
                      <IconButton icon="copy" label="Nhân bản" onClick={() => setCopying(p)} />
                      <IconButton icon="trash" label="Xóa" tone="danger" onClick={() => setDel(p)} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager meta={list.data?.meta} onPage={setPage} />
      {copying && (
        <ConfirmModal title={`Nhân bản: ${copying.title}`} confirmLabel="Tạo bản sao" onClose={() => setCopying(null)}
          message="Tạo trang mới (bản nháp) với cùng các khối và ảnh, tên thêm (bản sao). Sau đó bạn sửa tên, đường dẫn, nội dung cho dịp mới rồi bật hiển thị."
          onConfirm={async () => {
            const r = await adm<AdminLandingPage>("/landing-pages", { method: "POST", body: duplicateBody(copying) });
            navigate(`/admin/landing-pages/${r.data.id}`);
          }} />
      )}
      {del && (
        <ConfirmModal title={`Xóa: ${del.title}`} danger confirmLabel="Xóa" onClose={() => setDel(null)}
          message="Trang bị xóa hẳn, link /landing/... đã chia sẻ sẽ báo không tìm thấy. Nếu chỉ muốn tạm ẩn, hãy dùng nút Ẩn trang."
          onConfirm={async () => { await adm(`/landing-pages/${del.id}`, { method: "DELETE" }); list.reload(); }} />
      )}
    </>
  );
}
