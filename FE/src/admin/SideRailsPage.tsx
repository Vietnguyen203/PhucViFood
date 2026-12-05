import { useEffect, useState } from "react";
import { SideRailCard } from "../components/HomeSideRails";
import { DEFAULT_SIDE_RAILS, MAX_RAIL_LINKS, type SideRail, type SideRails } from "../lib/sideRails";
import { useAsync } from "../lib/useAsync";
import { useAdmin } from "./AdminContext";
import { ImageField } from "./ImageField";
import { ErrorBox, Field, Loading, fieldErrors, fmtDateTime } from "./ui";
import "../home.css";

type Side = "left" | "right";
type Saved = { value: SideRails; updatedAt: string } | null;
type RailForm = { isVisible: boolean; title: string; body: string; imageUrl: string; ctaLabel: string; ctaUrl: string; links: Array<{ label: string; url: string }> };
type Form = Record<Side, RailForm>;

const SIDES: Array<[Side, string]> = [["left", "Dải bên trái"], ["right", "Dải bên phải"]];
const LINK_HINT = "Trang trong cửa hàng (vd /orders, /affiliate), link http(s) như Zalo, hoặc tel:0972658293 để gọi.";

const toRailForm = (r: SideRail): RailForm => ({
  isVisible: r.isVisible, title: r.title, body: r.body ?? "", imageUrl: r.imageUrl ?? "", ctaLabel: r.ctaLabel ?? "", ctaUrl: r.ctaUrl ?? "",
  links: r.links.map((l) => ({ ...l })),
});
const toRail = (f: RailForm): SideRail => ({
  isVisible: f.isVisible, title: f.title.trim(), body: f.body.trim() || null, imageUrl: f.imageUrl.trim() || null,
  ctaLabel: f.ctaLabel.trim() || null, ctaUrl: f.ctaUrl.trim() || null,
  links: f.links.map((l) => ({ label: l.label.trim(), url: l.url.trim() })).filter((l) => l.label || l.url),
});
const toForm = (s: SideRails): Form => ({ left: toRailForm(s.left), right: toRailForm(s.right) });

/** Form một dải: lỗi lấy theo đường dẫn backend trả (vd left.title, left.links.0.url). */
function RailFields({ side, f, err, onChange }: { side: Side; f: RailForm; err: Record<string, string>; onChange: (next: RailForm) => void }) {
  const set = <K extends keyof RailForm>(k: K, v: RailForm[K]) => onChange({ ...f, [k]: v });
  const e = (k: string) => err[`${side}.${k}`];
  const setLink = (i: number, k: "label" | "url", v: string) => set("links", f.links.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  return (
    <>
      <label className="ad-check"><input type="checkbox" checked={f.isVisible} onChange={(ev) => set("isVisible", ev.target.checked)} /> Hiện ở trang chủ</label>
      <Field label="Tiêu đề *" error={e("title")}><input value={f.title} onChange={(ev) => set("title", ev.target.value)} maxLength={60} /></Field>
      <Field label="Mô tả" error={e("body")} hint={`${f.body.length}/300 ký tự. Có thể bỏ trống.`}>
        <textarea rows={3} value={f.body} onChange={(ev) => set("body", ev.target.value)} maxLength={300} />
      </Field>
      <div className="ad-grid2 ad-form-balanced">
        <Field label="Chữ trên nút" error={e("ctaLabel")} hint="Bỏ trống cả hai ô thì không có nút."><input value={f.ctaLabel} onChange={(ev) => set("ctaLabel", ev.target.value)} maxLength={40} /></Field>
        <Field label="Nút dẫn tới" error={e("ctaUrl")}><input value={f.ctaUrl} onChange={(ev) => set("ctaUrl", ev.target.value)} maxLength={300} placeholder="/affiliate hoặc tel:..." /></Field>
      </div>
      <fieldset className="ad-rail-links">
        <legend>Danh sách link (tối đa {MAX_RAIL_LINKS})</legend>
        {f.links.length === 0 && <p className="ad-muted" style={{ margin: 0 }}>Chưa có link nào.</p>}
        {f.links.map((l, i) => (
          <div className="ad-rail-link-row" key={i}>
            <Field label={`Chữ link ${i + 1}`} error={e(`links.${i}.label`)}><input value={l.label} onChange={(ev) => setLink(i, "label", ev.target.value)} maxLength={40} /></Field>
            <Field label={`Đích link ${i + 1}`} error={e(`links.${i}.url`)}><input value={l.url} onChange={(ev) => setLink(i, "url", ev.target.value)} maxLength={300} placeholder="/orders" /></Field>
            <button type="button" className="ad-btn" onClick={() => set("links", f.links.filter((_, j) => j !== i))} aria-label={`Xóa link ${i + 1}`}>Xóa</button>
          </div>
        ))}
        {f.links.length < MAX_RAIL_LINKS && <button type="button" className="ad-btn" onClick={() => set("links", [...f.links, { label: "", url: "" }])}>+ Thêm link</button>}
        <p className="ad-muted" style={{ margin: 0 }}>{LINK_HINT}</p>
      </fieldset>
      <ImageField label="Ảnh thay cho khối chữ (không bắt buộc)" value={f.imageUrl} onChange={(v) => set("imageUrl", v)} error={e("imageUrl")} maxSide={1400} aspect="original"
        hint="Có ảnh thì cả dải là ảnh, bấm vào ra đích của nút. Nên dùng ảnh dọc khoảng 1:2 (vd 440×880). Hai dải luôn cao bằng nhau nên ảnh có thể bị cắt bớt mép." />
    </>
  );
}

/** Admin sửa hai dải dọc hai bên trang chủ (mặc định trái: Chăm sóc khách hàng, phải: Đăng ký CTV). */
export default function SideRailsPage() {
  const { adm, notify } = useAdmin();
  const state = useAsync(async (signal) => (await adm<Saved>("/site-contents/side-rails", { signal })).data, []);
  const [f, setF] = useState<Form | null>(null);
  const [saved, setSaved] = useState<Saved>(null);
  const [err, setErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<unknown>(null);

  useEffect(() => {
    if (state.data === undefined) return;
    setSaved(state.data);
    setF(toForm(state.data?.value ?? DEFAULT_SIDE_RAILS));
  }, [state.data]);

  if (!f) return (<><div className="ad-head"><h1>Dải dọc hai bên</h1></div><ErrorBox error={state.error} onRetry={state.reload} /><Loading loading={state.loading} /></>);

  const preview: SideRails = { left: toRail(f.left), right: toRail(f.right) };
  const save = async () => {
    setBusy(true); setErr({}); setProblem(null);
    try {
      const { data } = await adm<NonNullable<Saved>>("/site-contents/side-rails", { method: "PUT", body: preview });
      setSaved(data);
      setF(toForm(data.value));
      notify("Đã lưu dải dọc hai bên");
    } catch (e) {
      const fe = fieldErrors(e);
      setErr(fe);
      if (Object.keys(fe).length === 0) setProblem(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="ad-head">
        <h1>Dải dọc hai bên</h1>
        <span className="ad-muted">{saved ? `Lưu lần cuối ${fmtDateTime(saved.updatedAt)}` : "Chưa lưu lần nào"}</span>
      </div>
      <p className="ad-muted" style={{ marginTop: 0 }}>
        Hai dải hiện ở hai bên trang chủ trên màn hình rộng (từ 1600px) khi khách cuộn qua banner đầu trang, ẩn khi tới khối Câu chuyện thương hiệu. Hai dải luôn cao bằng nhau.
        {saved ? "" : " Trang chủ đang dùng nội dung mặc định; bấm Lưu để dùng nội dung của bạn."}
      </p>
      <form onSubmit={(ev) => { ev.preventDefault(); void save(); }} noValidate>
        <div className="ad-rails-grid">
          {SIDES.map(([side, label]) => (
            <section className="ad-card" key={side} aria-labelledby={`rail-${side}`}>
              <h2 id={`rail-${side}`} style={{ marginTop: 0 }}>{label}</h2>
              <RailFields side={side} f={f[side]} err={err} onChange={(next) => setF((x) => (x ? { ...x, [side]: next } : x))} />
            </section>
          ))}
        </div>
        <ErrorBox error={problem} />
        <div className="ad-row-actions" style={{ justifyContent: "flex-start", margin: "12px 0" }}>
          <button type="submit" className="ad-btn primary" disabled={busy}>{busy ? "Đang lưu…" : "Lưu"}</button>
          <button type="button" className="ad-btn" disabled={busy} onClick={() => { setF(toForm(saved?.value ?? DEFAULT_SIDE_RAILS)); setErr({}); }}>Hoàn tác thay đổi</button>
        </div>
      </form>

      <h2>Xem trước</h2>
      <p className="ad-muted" style={{ marginTop: 0 }}>Theo nội dung đang sửa (chưa cần lưu), đúng bề rộng 220px như trên trang chủ.</p>
      <div className="ad-rails-preview" inert>
        {SIDES.map(([side, label]) => (
          <div className="home-rail" key={side} title={label}>
            {preview[side].isVisible && preview[side].title
              ? <SideRailCard rail={preview[side]} side={side} />
              : <p className="ad-muted">{preview[side].isVisible ? "Nhập tiêu đề để xem trước." : "Đang tắt: khách không thấy dải này."}</p>}
          </div>
        ))}
      </div>
    </>
  );
}
