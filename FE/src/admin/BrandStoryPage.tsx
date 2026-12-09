import { useEffect, useState } from "react";
import { BrandStorySection } from "../components/BrandStorySection";
import { DEFAULT_BRAND_STORY, type BrandStory } from "../lib/brandStory";
import { useAsync } from "../lib/useAsync";
import { useAdmin } from "./AdminContext";
import { WithFormatGuide } from "./FormatGuide";
import { ImageField } from "./ImageField";
import { ErrorBox, Field, Loading, fieldErrors, fmtDateTime } from "./ui";
import "../home.css";

/** Gợi ý đích cho nút của khối. */
const LINK_EXAMPLES: Array<[string, string]> = [["Trang Giới thiệu", "/info/about"], ["Khu sản phẩm", "/#best-sellers"], ["Tin tức", "/news"], ["Chương trình CTV", "/affiliate"]];
const BODY_MAX = 1500;

type Saved = { value: BrandStory; updatedAt: string } | null;
type Form = { isVisible: boolean; eyebrow: string; title: string; body: string; imageUrl: string; ctaLabel: string; ctaUrl: string };

const toForm = (s: BrandStory): Form => ({
  isVisible: s.isVisible, eyebrow: s.eyebrow ?? "", title: s.title, body: s.body, imageUrl: s.imageUrl ?? "", ctaLabel: s.ctaLabel ?? "", ctaUrl: s.ctaUrl ?? "",
});
const toStory = (f: Form): BrandStory => ({
  isVisible: f.isVisible, eyebrow: f.eyebrow.trim() || null, title: f.title.trim(), body: f.body.trim(),
  imageUrl: f.imageUrl.trim() || null, ctaLabel: f.ctaLabel.trim() || null, ctaUrl: f.ctaUrl.trim() || null,
});

/** Admin sửa khối "Câu chuyện thương hiệu" ở trang chủ, xem trước ngay bên dưới theo nội dung đang gõ. */
export default function BrandStoryPage() {
  const { adm, notify } = useAdmin();
  const state = useAsync(async (signal) => (await adm<Saved>("/site-contents/brand-story", { signal })).data, []);
  const [f, setF] = useState<Form | null>(null);
  const [saved, setSaved] = useState<Saved>(null);
  const [err, setErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<unknown>(null);

  useEffect(() => {
    if (state.data === undefined) return;
    setSaved(state.data);
    setF(toForm(state.data?.value ?? DEFAULT_BRAND_STORY));
  }, [state.data]);

  if (!f) return (<><div className="ad-head"><h1>Câu chuyện thương hiệu</h1></div><ErrorBox error={state.error} onRetry={state.reload} /><Loading loading={state.loading} /></>);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => (x ? { ...x, [k]: v } : x));
  const preview = toStory(f);
  const save = async () => {
    setBusy(true); setErr({}); setProblem(null);
    try {
      const { data } = await adm<NonNullable<Saved>>("/site-contents/brand-story", { method: "PUT", body: preview });
      setSaved(data);
      setF(toForm(data.value));
      notify("Đã lưu câu chuyện thương hiệu");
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
        <h1>Câu chuyện thương hiệu</h1>
        <span className="ad-muted">{saved ? `Lưu lần cuối ${fmtDateTime(saved.updatedAt)}` : "Chưa lưu lần nào"}</span>
      </div>
      <p className="ad-muted" style={{ marginTop: 0 }}>
        Khối hiện ở cuối trang chủ, ngay trên chân trang. {saved ? "" : "Trang chủ đang dùng nội dung mặc định lấy từ trang Giới thiệu; bấm Lưu để dùng nội dung của bạn."}
      </p>

      <form className="ad-card" onSubmit={(e) => { e.preventDefault(); void save(); }} noValidate>
        <label className="ad-check"><input type="checkbox" checked={f.isVisible} onChange={(e) => set("isVisible", e.target.checked)} /> Hiện ở trang chủ</label>
        <div className="ad-grid2 ad-form-balanced">
          <Field label="Dòng nhỏ trên tiêu đề" error={err.eyebrow} hint="Vd: Câu chuyện Phúc Vị. Có thể bỏ trống.">
            <input value={f.eyebrow} onChange={(e) => set("eyebrow", e.target.value)} maxLength={60} />
          </Field>
          <Field label="Tiêu đề *" error={err.title}>
            <input value={f.title} onChange={(e) => set("title", e.target.value)} maxLength={120} required />
          </Field>
        </div>
        <WithFormatGuide>
          <Field label="Nội dung *" error={err.body} hint={`${f.body.length}/${BODY_MAX} ký tự.`}>
            <textarea value={f.body} onChange={(e) => set("body", e.target.value)} maxLength={BODY_MAX} rows={9} required />
          </Field>
        </WithFormatGuide>
        <ImageField label="Ảnh (không bắt buộc)" value={f.imageUrl} onChange={(v) => set("imageUrl", v)} error={err.imageUrl} maxSide={1600} aspect="16:9"
          hint="Ảnh thật của Phúc Vị (cửa hàng, sản phẩm, người làm). Hiện làm ảnh nền bên phải, mờ dần sang phía chữ, nên để món ăn lệch về bên phải. Bỏ trống thì dùng ảnh món ăn mặc định." />
        <div className="ad-grid2 ad-form-balanced">
          <Field label="Chữ trên nút" error={err.ctaLabel} hint="Vd: Tìm hiểu về Phúc Vị. Bỏ trống cả hai ô thì không có nút.">
            <input value={f.ctaLabel} onChange={(e) => set("ctaLabel", e.target.value)} maxLength={40} />
          </Field>
          <Field label="Nút dẫn tới" error={err.ctaUrl}>
            <input value={f.ctaUrl} onChange={(e) => set("ctaUrl", e.target.value)} maxLength={300} placeholder="/info/about hoặc https://..." />
          </Field>
        </div>
        <p className="ad-muted" style={{ marginTop: 0 }}>
          Gợi ý: {LINK_EXAMPLES.map(([label, link], i) => <span key={link}>{i > 0 && " · "}<button type="button" className="ad-link" onClick={() => set("ctaUrl", link)}>{label}</button></span>)}
        </p>
        <ErrorBox error={problem} />
        <div className="ad-row-actions">
          <button type="submit" className="ad-btn primary" disabled={busy}>{busy ? "Đang lưu…" : "Lưu"}</button>
          <button type="button" className="ad-btn" disabled={busy} onClick={() => { setF(toForm(saved?.value ?? DEFAULT_BRAND_STORY)); setErr({}); }}>Hoàn tác thay đổi</button>
        </div>
      </form>

      <h2 style={{ marginTop: 20 }}>Xem trước</h2>
      <p className="ad-muted" style={{ marginTop: 0 }}>
        {f.isVisible ? "Như khách thấy, theo nội dung đang sửa (chưa cần lưu)." : "Đang tắt: khách không thấy khối này. Bản xem trước chỉ để bạn tham khảo."}
      </p>
      <div className="ad-brand-story-preview" inert>
        {preview.title && preview.body ? <BrandStorySection story={preview} /> : <p className="ad-muted" style={{ padding: 16 }}>Nhập tiêu đề và nội dung để xem trước.</p>}
      </div>
    </>
  );
}
