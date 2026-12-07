import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ApiError, describeError } from "../lib/api";
import type { AdminLandingPage } from "../lib/admin/types";
import { BLOCK_INFO, BLOCK_TYPES, duplicateBody, emptyBlock, groupBlockErrors, LANDING_THEMES, moveItem, type LandingBlock, type LandingBlockType, type LandingTheme } from "../lib/landing";
import { LANDING_TEMPLATES, placeholderBlocks, type LandingTemplate } from "../lib/landingTemplates";
import { slugify } from "../lib/slug";
import { LandingLivePreview } from "./LandingLivePreview";
import { LandingBlockPreview } from "./LandingBlockPreview";
import { useProductSource } from "../components/useProductSource";
import { CartProvider } from "../context/CartContext";
import { WishlistProvider } from "../context/WishlistContext";
// Giao diện cửa hàng cho ô xem trước từng khối (các lớp đều có tiền tố home-/shop-/lp- nên không ảnh hưởng khu admin).
import "../home.css";
import "../shop.css";
import { useAdmin } from "./AdminContext";
import { ImageField } from "./ImageField";
import { AdIcon, IconButton } from "./icons";
import { BlockFields } from "./LandingBlockFields";
import { ConfirmModal, ErrorBox, Field, fieldErrors, Loading } from "./ui";


interface Form { title: string; theme: LandingTheme; slug: string; seoDescription: string; coverImageUrl: string; isPublished: boolean; blocks: LandingBlock[] }

const toForm = (p?: AdminLandingPage): Form => ({
  title: p?.title ?? "", theme: p?.theme ?? "DEFAULT", slug: p?.slug ?? "", seoDescription: p?.seoDescription ?? "", coverImageUrl: p?.coverImageUrl ?? "",
  isPublished: p?.isPublished ?? false, blocks: p?.blocks ?? [emptyBlock("hero")],
});

/** Ghép landing page: thông tin trang, rồi các khối theo thứ tự hiện (thêm, sửa, đổi chỗ, xóa). /admin/landing-pages/:id ("new" = tạo mới). */
export default function LandingPageEditor() {
  const { id = "new" } = useParams();
  const isNew = id === "new";
  const navigate = useNavigate();
  const { adm, notify } = useAdmin();
  const [saved, setSaved] = useState<AdminLandingPage | null>(null);
  const [form, setForm] = useState<Form>(() => toForm());
  const [loading, setLoading] = useState(!isNew);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [blockErrors, setBlockErrors] = useState<ReturnType<typeof groupBlockErrors>>({ general: [], byBlock: {} });
  const [message, setMessage] = useState<string | null>(null);
  const [addType, setAddType] = useState<LandingBlockType>("text");
  const [removing, setRemoving] = useState<number | null>(null);
  // Xem cả trang: mở toàn màn hình khi bấm (mỗi khối đã có xem trước riêng bên cạnh).
  const [showPreview, setShowPreview] = useState(false);
  const productSource = useProductSource();
  // Khối đang sửa: khung xem trước cuộn tới khối này.
  const [activeBlock, setActiveBlock] = useState<number | null>(null);
  // Trang mới: chọn mẫu trước khi vào form.
  const [picked, setPicked] = useState(!isNew);
  // Trang mới: đường dẫn tự đi theo tên trang cho tới khi admin tự sửa ô đường dẫn. Trang đã có: giữ nguyên (đổi thì link cũ hỏng).
  const [slugAuto, setSlugAuto] = useState(isNew);
  const [reloadKey, setReloadKey] = useState(0);
  const [copying, setCopying] = useState(false);
  // Khóa ổn định cho từng khối (đổi chỗ khối không làm lẫn trạng thái ô nhập giữa các khối).
  const [keys, setKeys] = useState<number[]>([]);
  const nextKey = useRef(0);
  const freshKeys = (n: number) => Array.from({ length: n }, () => nextKey.current++);
  useEffect(() => { setKeys((k) => (k.length === form.blocks.length ? k : freshKeys(form.blocks.length))); }, [form.blocks.length]);

  useEffect(() => {
    setSlugAuto(isNew);
    setPicked(!isNew);
    setActiveBlock(null);
    if (isNew) { setSaved(null); setForm(toForm()); setLoading(false); return; }
    let live = true;
    setLoading(true); setLoadError(null);
    adm<AdminLandingPage>(`/landing-pages/${id}`)
      .then((r) => { if (live) { setSaved(r.data); setForm(toForm(r.data)); } })
      .catch((e) => { if (live) setLoadError(e); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [adm, id, isNew, reloadKey]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const setBlock = (i: number, b: LandingBlock) => setForm((f) => ({ ...f, blocks: f.blocks.map((x, j) => (j === i ? b : x)) }));
  const dirty = !saved || JSON.stringify(toForm(saved)) !== JSON.stringify(form);

  function pickTemplate(t: LandingTemplate) {
    setForm({ ...toForm(), title: t.title, theme: t.theme, slug: slugify(t.title), seoDescription: t.seoDescription, blocks: structuredClone(t.blocks) });
    setPicked(true);
  }

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    if (busy) return;
    setMessage(null); setErrors({}); setBlockErrors({ general: [], byBlock: {} });
    // Đoạn chữ mẫu chưa sửa thì không cho bật hiển thị (vẫn lưu nháp được).
    const leftovers = placeholderBlocks(form.blocks);
    if (form.isPublished && leftovers.length) {
      setBlockErrors({ general: [], byBlock: Object.fromEntries(leftovers.map((i) => [i, ["Còn đoạn chữ mẫu \"Sửa đoạn này\": viết lại trước khi bật hiển thị."]])) });
      setMessage("Chưa lưu: còn đoạn chữ mẫu chưa sửa. Sửa lại, hoặc tắt \"Đang hiện\" để lưu nháp.");
      return;
    }
    setBusy(true);
    const body = {
      title: form.title.trim(), theme: form.theme, seoDescription: form.seoDescription.trim(), coverImageUrl: form.coverImageUrl.trim(), isPublished: form.isPublished, blocks: form.blocks,
      ...(slugify(form.slug) ? { slug: slugify(form.slug) } : {}),
    };
    try {
      const r = isNew ? await adm<AdminLandingPage>("/landing-pages", { method: "POST", body }) : await adm<AdminLandingPage>(`/landing-pages/${id}`, { method: "PATCH", body });
      setSaved(r.data); setForm(toForm(r.data));
      notify("Đã lưu");
      if (isNew) navigate(`/admin/landing-pages/${r.data.id}`, { replace: true });
    } catch (e) {
      setErrors(e instanceof ApiError && e.status === 409 ? { slug: `${e.message}: đổi đường dẫn khác.` } : fieldErrors(e));
      if (e instanceof ApiError && Array.isArray(e.details)) {
        const d = (e.details as Array<{ field?: string; messages?: string[] }>).find((x) => x.field === "blocks");
        if (d?.messages) setBlockErrors(groupBlockErrors(d.messages));
      }
      setMessage(e instanceof ApiError && e.status === 400 ? "Chưa lưu: vui lòng kiểm tra các chỗ được đánh dấu." : describeError(e));
    } finally { setBusy(false); }
  }

  const setTitle = (title: string) => setForm((f) => ({ ...f, title, slug: slugAuto ? slugify(title) : f.slug }));

  if (loading) return <Loading loading />;
  if (loadError) return <><p><Link to="/admin/landing-pages">← Landing page</Link></p><ErrorBox error={loadError} onRetry={() => setReloadKey((k) => k + 1)} /></>;

  if (!picked) {
    return (
      <div className="ad-lp-editor">
        <p className="ad-muted"><Link to="/admin/landing-pages">← Landing page</Link></p>
        <div className="ad-head"><h1>Tạo landing page</h1></div>
        <p className="ad-muted">Chọn một mẫu để bắt đầu. Mẫu xếp sẵn các khối và gợi ý chữ; bạn chọn sản phẩm, thêm ảnh và sửa lại các đoạn ghi "Sửa đoạn này".</p>
        <ul className="ad-lp-templates">
          {LANDING_TEMPLATES.map((t) => (
            <li key={t.key}>
              <button type="button" className="ad-lp-template" onClick={() => pickTemplate(t)}>
                <b>{t.label}</b>
                <span>{t.description}</span>
                <small>{t.blocks.length} khối: {t.blocks.map((b) => BLOCK_INFO[b.type].label).join(", ")}</small>
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <CartProvider><WishlistProvider>
    <div className="ad-lp-layout">
    <form className="ad-lp-editor" onSubmit={submit} noValidate>
      <p className="ad-muted"><Link to="/admin/landing-pages">← Landing page</Link></p>
      <div className="ad-head">
        <h1>{isNew ? "Tạo landing page" : saved?.title || "Landing page"}</h1>
        <div className="ad-row-actions">
          <button type="button" className="ad-btn" onClick={() => setShowPreview(true)}>Xem cả trang</button>
          {saved && <button type="button" className="ad-btn" onClick={() => setCopying(true)}>Nhân bản</button>}
          {saved?.isPublished && <a className="ad-btn" href={`/landing/${saved.slug}`} target="_blank" rel="noopener noreferrer">Mở trang <AdIcon name="external" size={15} /></a>}
        </div>
      </div>

      <section className="ad-card ad-lp-section" aria-labelledby="lp-info">
        <h2 id="lp-info">Thông tin trang</h2>
        <div className="ad-grid2">
          <Field label="Tên trang *" error={errors.title}><input value={form.title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="Vd Quà Tết 2027" /></Field>
          <Field label="Đường dẫn (slug)" error={errors.slug}
            hint={slugAuto ? "Tự tạo theo tên trang; sửa ô này nếu muốn đường dẫn khác." : isNew ? "Chữ thường không dấu, nối bằng gạch ngang." : "Đổi sau khi đã chia sẻ thì link cũ sẽ hỏng."}>
            <input value={form.slug} maxLength={80} placeholder="tu-tao-theo-ten-trang"
              onChange={(e) => { setSlugAuto(false); set("slug", e.target.value); }}
              onBlur={() => set("slug", slugify(form.slug))} />
          </Field>
        </div>
        <p className="ad-lp-url">
          Link trang: <code>{window.location.origin}/landing/{slugify(form.slug) || "…"}</code>
          {!slugAuto && slugify(form.title) && slugify(form.slug) !== slugify(form.title) && (
            <button type="button" className="ad-link" onClick={() => { setSlugAuto(true); set("slug", slugify(form.title)); }}>Tạo lại theo tên trang</button>
          )}
        </p>
        <Field label="Chủ đề màu" error={errors.theme} hint="Đổi màu nút, tiêu đề và nền của trang theo dịp; Màu thương hiệu giữ như cửa hàng.">
          <select value={form.theme} onChange={(e) => set("theme", e.target.value as LandingTheme)}>
            {LANDING_THEMES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </Field>
        <Field label="Mô tả khi chia sẻ" error={errors.seoDescription} hint="Hiện trên Google, Facebook, Zalo khi gửi link (tối đa 300 ký tự).">
          <textarea rows={2} value={form.seoDescription} maxLength={300} onChange={(e) => set("seoDescription", e.target.value)} />
        </Field>
        <ImageField label="Ảnh khi chia sẻ" value={form.coverImageUrl} onChange={(v) => set("coverImageUrl", v)} error={errors.coverImageUrl} maxSide={1200} aspect="16:9" hint="Không bắt buộc. Ảnh ngang 16:9." />
        <label className="ad-check"><input type="checkbox" checked={form.isPublished} onChange={(e) => set("isPublished", e.target.checked)} /> Đang hiện (khách mở được link)</label>
      </section>

      <h2 className="ad-lp-blocks-title">Các khối ({form.blocks.length})</h2>
      {blockErrors.general.length > 0 && <p className="ad-error" role="alert">{blockErrors.general.join(" · ")}</p>}
      {form.blocks.length === 0 && <p className="ad-muted">Chưa có khối nào. Thêm khối ở bên dưới.</p>}
      {form.blocks.map((b, i) => {
        const errs = blockErrors.byBlock[i];
        return (
          <section key={keys[i] ?? `i${i}`} className={`ad-card ad-lp-section${errs ? " invalid" : ""}${activeBlock === i ? " is-active" : ""}`} aria-label={`Khối ${i + 1}: ${BLOCK_INFO[b.type].label}`}
            onFocusCapture={() => setActiveBlock(i)} onMouseDown={() => setActiveBlock(i)}>
            <div className="ad-lp-block-head">
              <div>
                <h3>{i + 1}. {BLOCK_INFO[b.type].label}</h3>
                <small className="ad-muted">{BLOCK_INFO[b.type].hint}</small>
              </div>
              <div className="ad-row-actions">
                <IconButton icon="up" label={`Đưa khối ${i + 1} lên`} disabled={i === 0} onClick={() => { set("blocks", moveItem(form.blocks, i, -1)); setKeys((k) => moveItem(k, i, -1)); }} />
                <IconButton icon="down" label={`Đưa khối ${i + 1} xuống`} disabled={i === form.blocks.length - 1} onClick={() => { set("blocks", moveItem(form.blocks, i, 1)); setKeys((k) => moveItem(k, i, 1)); }} />
                <IconButton icon="trash" label={`Xóa khối ${i + 1}`} tone="danger" onClick={() => setRemoving(i)} />
              </div>
            </div>
            {errs && <ul className="ad-error ad-lp-errors" role="alert">{errs.map((m, j) => <li key={j}>{m}</li>)}</ul>}
            <div className="ad-lp-block-body"><div className="ad-lp-block-grid">
              <div className="ad-lp-block-fields"><BlockFields block={b} onChange={(nb) => setBlock(i, nb)} /></div>
              <LandingBlockPreview block={b} isFirstHero={i === form.blocks.findIndex((x) => x.type === "hero")} theme={form.theme} source={productSource} />
            </div></div>
          </section>
        );
      })}

      <div className="ad-lp-add">
        <Field label="Thêm khối">
          <select value={addType} onChange={(e) => setAddType(e.target.value as LandingBlockType)}>
            {BLOCK_TYPES.map((t) => <option key={t} value={t}>{BLOCK_INFO[t].label}</option>)}
          </select>
        </Field>
        <button type="button" className="ad-btn" disabled={form.blocks.length >= 30} onClick={() => { set("blocks", [...form.blocks, emptyBlock(addType)]); setKeys((k) => [...k, ...freshKeys(1)]); }}>+ Thêm khối</button>
      </div>

      <div className="ad-lp-savebar">
        {message && <p className="ad-error" role="alert">{message}</p>}
        <span className="ad-muted" role="status">{dirty ? "Có thay đổi chưa lưu" : "Đã lưu"}</span>
        <button type="submit" className="ad-btn primary" disabled={busy}>{busy ? "Đang lưu..." : isNew ? "Tạo trang" : "Lưu thay đổi"}</button>
      </div>
    </form>

      {removing !== null && form.blocks[removing] && (
        <ConfirmModal title={`Xóa khối ${removing + 1}: ${BLOCK_INFO[form.blocks[removing].type].label}`} danger confirmLabel="Xóa khối" onClose={() => setRemoving(null)}
          message="Khối bị bỏ khỏi trang sau khi bạn bấm Lưu thay đổi."
          onConfirm={async () => {
            const i = removing;
            set("blocks", form.blocks.filter((_, j) => j !== i));
            setKeys((k) => k.filter((_, j) => j !== i));
            setBlockErrors({ general: [], byBlock: {} });
          }} />
      )}
      {copying && saved && (
        <ConfirmModal title={`Nhân bản: ${saved.title}`} confirmLabel="Tạo bản sao" onClose={() => setCopying(false)}
          message={dirty ? "Bản sao lấy theo bản đã lưu; thay đổi chưa lưu ở trang này không được chép. Trang mới là bản nháp, tên thêm (bản sao)." : "Tạo trang mới (bản nháp) với cùng các khối và ảnh, tên thêm (bản sao). Sau đó sửa cho dịp mới rồi bật hiển thị."}
          onConfirm={async () => {
            const r = await adm<AdminLandingPage>("/landing-pages", { method: "POST", body: duplicateBody(saved) });
            notify("Đã tạo bản sao");
            navigate(`/admin/landing-pages/${r.data.id}`);
          }} />
      )}
      {showPreview && <LandingLivePreview title={form.title} theme={form.theme} blocks={form.blocks} focusIndex={activeBlock} onClose={() => setShowPreview(false)} />}
    </div>
    </WishlistProvider></CartProvider>
  );
}
