import { useEffect, useMemo, useState } from "react";
import { RichText } from "../components/RichText";
import { DEFAULT_INFO_PAGES, INFO_BODY_MAX, INFO_PAGES, parseRichText, type InfoContent, type InfoSlug } from "../lib/infoPages";
import { useAsync } from "../lib/useAsync";
import { useAdmin } from "./AdminContext";
import { ErrorBox, Field, Loading, fieldErrors, fmtDateTime } from "./ui";
import "../shop.css";

type Saved = Partial<Record<InfoSlug, { value: InfoContent; updatedAt: string }>>;

/** Cách viết thân trang (khớp parseRichText): gõ gì → khách thấy gì. */
const FORMAT_HELP: Array<{ code: string; result: React.ReactNode }> = [
  { code: "## Cam kết", result: <b className="ad-info-help-heading">Cam kết</b> },
  { code: "- Giao đúng hàng", result: <ul><li>Giao đúng hàng</li></ul> },
  { code: "1. Chọn sản phẩm", result: <ol><li>Chọn sản phẩm</li></ol> },
  { code: "**097 265 82 93**", result: <b>097 265 82 93</b> },
  { code: "[Tra cứu đơn](/orders)", result: <span className="ad-info-help-link">Tra cứu đơn</span> },
];

/** Chú thích cách gõ, đặt cạnh ô nội dung (điện thoại: dưới ô). */
function FormatGuide() {
  return (
    <aside className="ad-info-help" aria-labelledby="info-help-title">
      <h3 id="info-help-title">Cách gõ</h3>
      <table>
        <thead><tr><th>Gõ</th><th>Khách thấy</th></tr></thead>
        <tbody>{FORMAT_HELP.map((h) => <tr key={h.code}><td><code>{h.code}</code></td><td>{h.result}</td></tr>)}</tbody>
      </table>
      <ul className="ad-info-help-notes">
        <li>Sau <code>##</code>, <code>-</code>, <code>1.</code> phải có <b>một dấu cách</b>.</li>
        <li>Để <b>một dòng trống</b> giữa hai đoạn văn.</li>
        <li>Link: chữ trong <code>[ ]</code>, đường dẫn trong <code>( )</code>. Dùng được trang trong web (<code>/orders</code>), <code>https://...</code>, <code>tel:0972658293</code>, <code>mailto:...</code>.</li>
        <li>Không chắc thì xem phần <b>Xem trước</b> bên dưới.</li>
      </ul>
    </aside>
  );
}

/**
 * Admin sửa 5 trang thông tin (Giới thiệu, Liên hệ, chính sách giao hàng, đổi trả, thanh toán).
 * Mỗi trang một tab; nội dung đang gõ của từng tab được giữ khi chuyển tab, xem trước ngay bên dưới.
 */
export default function InfoPagesPage() {
  const { adm, notify } = useAdmin();
  const state = useAsync(async (signal) => (await adm<Saved>("/site-contents/info-pages", { signal })).data, []);
  const [saved, setSaved] = useState<Saved>({});
  const [drafts, setDrafts] = useState<Partial<Record<InfoSlug, InfoContent>>>({});
  const [slug, setSlug] = useState<InfoSlug>("about");
  const [err, setErr] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (state.data) setSaved(state.data); }, [state.data]);

  const base = (s: InfoSlug): InfoContent => saved[s]?.value ?? DEFAULT_INFO_PAGES[s];
  const current = drafts[slug] ?? base(slug);
  const dirty = (s: InfoSlug) => !!drafts[s] && (drafts[s]!.title !== base(s).title || drafts[s]!.body !== base(s).body);
  const blocks = useMemo(() => parseRichText(current.body), [current.body]);
  const set = (patch: Partial<InfoContent>) => setDrafts((d) => ({ ...d, [slug]: { ...current, ...patch } }));

  if (!state.data) return (<><div className="ad-head"><h1>Trang thông tin</h1></div><ErrorBox error={state.error} onRetry={state.reload} /><Loading loading={state.loading} /></>);

  async function save() {
    setBusy(true); setErr({}); setProblem(null);
    try {
      const { data } = await adm<{ value: InfoContent; updatedAt: string }>(`/site-contents/info-pages/${slug}`, { method: "PUT", body: { title: current.title.trim(), body: current.body.trim() } });
      setSaved((s) => ({ ...s, [slug]: data }));
      setDrafts((d) => { const { [slug]: _drop, ...rest } = d; return rest; });
      notify(`Đã lưu trang ${INFO_PAGES.find((p) => p.slug === slug)!.label}`);
    } catch (e) {
      const fe = fieldErrors(e);
      setErr(fe);
      if (Object.keys(fe).length === 0) setProblem(e);
    } finally {
      setBusy(false);
    }
  }

  const s = saved[slug];
  return (
    <>
      <div className="ad-head">
        <h1>Trang thông tin</h1>
        <a className="ad-btn" href={`/info/${slug}`} target="_blank" rel="noreferrer">Xem trang ↗</a>
      </div>
      <p className="ad-muted" style={{ marginTop: 0 }}>Các trang ở chân trang và thanh cam kết: Giới thiệu, Liên hệ, chính sách. Chọn trang, sửa rồi bấm Lưu.</p>
      <div className="ad-tabs ad-info-tabs" role="tablist" aria-label="Chọn trang">
        {INFO_PAGES.map((p) => (
          <button key={p.slug} role="tab" aria-selected={slug === p.slug} className={slug === p.slug ? "active" : ""} onClick={() => { setSlug(p.slug); setErr({}); setProblem(null); }}>
            {p.label}{dirty(p.slug) && <span className="ad-info-dirty" title="Có thay đổi chưa lưu" aria-label="(chưa lưu)"> •</span>}
          </button>
        ))}
      </div>

      <form className="ad-card" onSubmit={(e) => { e.preventDefault(); void save(); }} noValidate>
        <p className="ad-muted" style={{ marginTop: 0 }}>
          Đường dẫn: <b>/info/{slug}</b> · {s ? `Lưu lần cuối ${fmtDateTime(s.updatedAt)}` : "Chưa lưu lần nào: khách đang xem nội dung mặc định."}
        </p>
        <Field label="Tiêu đề trang *" error={err.title}>
          <input value={current.title} onChange={(e) => set({ title: e.target.value })} maxLength={120} required />
        </Field>
        <div className="ad-info-editor">
          <Field label="Nội dung *" error={err.body} hint={`${current.body.length.toLocaleString("vi-VN")}/${INFO_BODY_MAX.toLocaleString("vi-VN")} ký tự.`}>
            <textarea value={current.body} onChange={(e) => set({ body: e.target.value })} maxLength={INFO_BODY_MAX} rows={18} required className="ad-info-body" />
          </Field>
          <FormatGuide />
        </div>
        <ErrorBox error={problem} />
        <div className="ad-row-actions" style={{ justifyContent: "flex-start" }}>
          <button type="submit" className="ad-btn primary" disabled={busy || !current.title.trim() || !current.body.trim()}>{busy ? "Đang lưu…" : "Lưu"}</button>
          <button type="button" className="ad-btn" disabled={busy || !dirty(slug)} onClick={() => setDrafts((d) => { const { [slug]: _drop, ...rest } = d; return rest; })}>Hoàn tác thay đổi</button>
          <button type="button" className="ad-btn" disabled={busy} onClick={() => set(DEFAULT_INFO_PAGES[slug])} title="Điền lại nội dung gốc ban đầu (chưa lưu cho đến khi bấm Lưu)">Dùng nội dung mặc định</button>
        </div>
      </form>

      <h2 style={{ marginTop: 20 }}>Xem trước</h2>
      <p className="ad-muted" style={{ marginTop: 0 }}>Như khách thấy, theo nội dung đang sửa (chưa cần lưu).</p>
      <div className="ad-info-preview" inert>
        <h1 className="shop-title">{current.title || "(chưa có tiêu đề)"}</h1>
        <div className="shop-card shop-info-body">{blocks.length ? <RichText blocks={blocks} /> : <p className="ad-muted">Chưa có nội dung.</p>}</div>
      </div>
    </>
  );
}
