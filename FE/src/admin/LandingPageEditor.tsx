import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ApiError, describeError } from "../lib/api";
import type { AdminLandingPage } from "../lib/admin/types";
import { BACKGROUND_OPACITIES, BLOCK_INFO, BLOCK_TYPES, blockAnchors, DEFAULT_BACKGROUND_OPACITY, toBackground, CORE_LABELS, checkRequired, coreBlockIndexes, ensureCoreBlocks, blocksForSave, describeIssue, dropIndex, duplicateBody, emptyBlock, LANDING_THEMES, parseBlockIssues, type BlockIssue, moveItem, moveTo, type LandingBlock, type LandingBlockType, type LandingTheme, withCoreBlocks } from "../lib/landing";
import { LANDING_TEMPLATES, placeholderBlocks, type LandingTemplate } from "../lib/landingTemplates";
import { LandingBlockOrder } from "./LandingBlockOrder";
import { LandingDragPreview } from "./LandingDragPreview";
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
import { BlockFields, PageBlocksCtx, PageIdCtx, PageThemeCtx } from "./LandingBlockFields";
import type { LinkOption } from "../lib/admin/linkOptions";
import { ConfirmModal, ErrorBox, Field, fieldErrors, Loading } from "./ui";

interface Form { title: string; theme: LandingTheme; seoDescription: string; coverImageUrl: string; backgroundImageUrl: string; backgroundOpacity: number; isPublished: boolean; blocks: LandingBlock[] }

const toForm = (p?: AdminLandingPage): Form => ({
  title: p?.title ?? "", theme: p?.theme ?? "DEFAULT", seoDescription: p?.seoDescription ?? "", coverImageUrl: p?.coverImageUrl ?? "",
  backgroundImageUrl: p?.backgroundImageUrl ?? "", backgroundOpacity: p?.backgroundOpacity ?? DEFAULT_BACKGROUND_OPACITY,
  // Trang thiếu khối chính nào (Banner, Giới thiệu, Danh mục, Sản phẩm) thì thêm khối trống lên đầu; thứ tự đã kéo được giữ.
  isPublished: p?.isPublished ?? false, blocks: ensureCoreBlocks(p?.blocks ?? []),
});

/** Tên ô trang để báo lỗi. */
const PAGE_FIELD_LABEL: Record<string, string> = { title: "Tên trang", slug: "Đường dẫn", seoDescription: "Mô tả khi chia sẻ", coverImageUrl: "Ảnh khi chia sẻ", backgroundImageUrl: "Ảnh nền trang", backgroundOpacity: "Độ đậm nền", theme: "Chủ đề màu" };
/** Hiện tối đa chừng này chỗ trong câu báo, còn lại ghi "và N chỗ khác". */
const SUMMARY_LIMIT = 3;

/** Câu báo ở thanh lưu: liệt kê vài chỗ cần sửa đầu tiên. */
function summarize(pageErrors: Record<string, string>, issues: readonly BlockIssue[], blocks: readonly LandingBlock[]): string {
  const parts = [
    ...Object.entries(pageErrors).map(([k, m]) => `${PAGE_FIELD_LABEL[k] ?? k}: ${m}`),
    ...issues.map((x) => `Khối ${x.block + 1} (${blocks[x.block] ? BLOCK_INFO[blocks[x.block].type].label : "?"}) · ${describeIssue(x)}`),
  ];
  if (!parts.length) return "Chưa lưu: vui lòng kiểm tra các chỗ được đánh dấu.";
  const more = parts.length - SUMMARY_LIMIT;
  return `Chưa lưu, còn ${parts.length} chỗ cần sửa: ${parts.slice(0, SUMMARY_LIMIT).join("; ")}${more > 0 ? `; và ${more} chỗ khác` : ""}.`;
}

/** Ghép landing page: thông tin trang, rồi các khối theo thứ tự hiện (thêm, sửa, đổi chỗ, xóa). /admin/landing-pages/:id ("new" = tạo mới). */
export default function LandingPageEditor() {
  const { id = "new" } = useParams();
  const isNew = id === "new";
  const navigate = useNavigate();
  const { adm, notify } = useAdmin();
  const [saved, setSaved] = useState<AdminLandingPage | null>(null);
  const [form, setForm] = useState<Form>(() => toForm());
  // Ảnh nền trang cho khung xem trước (giữ nguyên đối tượng khi không đổi để khung không gửi lại nội dung).
  // Khối của trang này cho ô đích bấm (nhóm Landing page): bấm nút thì cuộn tới khối đó.
  const pageBlocks = useMemo<LinkOption[]>(() => {
    const ids = blockAnchors(form.blocks);
    return form.blocks.map((b, i) => ({ value: `#${ids[i]}`, label: (b as { title?: string }).title?.trim() || BLOCK_INFO[b.type].label, group: "Landing page" as const }));
  }, [form.blocks]);
  const background = useMemo(() => toBackground(form.backgroundImageUrl, form.backgroundOpacity), [form.backgroundImageUrl, form.backgroundOpacity]);
  const [loading, setLoading] = useState(!isNew);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [blockErrors, setBlockErrors] = useState<{ general: string[]; issues: BlockIssue[] }>({ general: [], issues: [] });
  // Tăng sau mỗi lần lưu không được: cuộn tới và đặt con trỏ vào chỗ cần sửa đầu tiên.
  const [jump, setJump] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!jump) return;
    const root = formRef.current;
    const INVALID = ".ad-field.invalid, .ad-image-field.invalid";
    const first = root?.querySelector<HTMLElement>(`${INVALID}, .ad-lp-errors, .ad-error[role=alert]`);
    if (!root || !first) return;
    // Lỗi ghi ở đầu khối: nhảy tới ô lỗi đầu tiên trong khối đó (nếu có), không thì tới khối.
    const target = first.matches(INVALID) ? first : first.closest("section")?.querySelector<HTMLElement>(INVALID) ?? first;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
    target.querySelector<HTMLElement>("input:not([hidden]), textarea, select, button:not(:disabled)")?.focus({ preventScroll: true });
  }, [jump]);
  const [message, setMessage] = useState<string | null>(null);
  const [addType, setAddType] = useState<LandingBlockType>("text");
  const [removing, setRemoving] = useState<number | null>(null);
  // Xem cả trang: mở toàn màn hình, kéo thả danh sách khối bên trái để sắp xếp, trang bên phải đổi theo.
  const [showPreview, setShowPreview] = useState(false);
  const productSource = useProductSource();
  // Khối đang sửa: khung xem trước cuộn tới khối này.
  const [activeBlock, setActiveBlock] = useState<number | null>(null);
  // Trang mới: chọn mẫu trước khi vào form.
  const [picked, setPicked] = useState(!isNew);
  const [reloadKey, setReloadKey] = useState(0);
  const [copying, setCopying] = useState(false);
  // Khóa ổn định cho từng khối (đổi chỗ khối không làm lẫn trạng thái ô nhập giữa các khối).
  const [keys, setKeys] = useState<number[]>([]);
  // Kéo thả khối: grab = khối vừa nhấn tay nắm (chỉ kéo được từ tay nắm, không kéo nhầm khi bôi chữ trong ô);
  // dragFrom = khối đang kéo; dropAt = chỗ sẽ thả (trên hay dưới khối nào).
  const [grab, setGrab] = useState<number | null>(null);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dropAt, setDropAt] = useState<{ index: number; after: boolean } | null>(null);
  useEffect(() => {
    if (grab === null) return;
    const release = () => { if (dragFrom === null) setGrab(null); };
    window.addEventListener("pointerup", release);
    return () => window.removeEventListener("pointerup", release);
  }, [grab, dragFrom]);
  // Lúc kéo, mọi khối thu gọn còn dòng tên: đưa khối đang kéo vào giữa màn hình để thấy được chỗ thả.
  useEffect(() => {
    if (dragFrom !== null) document.querySelector(`[data-block="${dragFrom}"]`)?.scrollIntoView({ block: "center" });
  }, [dragFrom]);
  const endDrag = () => { setGrab(null); setDragFrom(null); setDropAt(null); };
  const dropBlock = () => {
    if (dragFrom !== null && dropAt) {
      const to = dropIndex(dragFrom, dropAt.index, dropAt.after);
      if (to !== dragFrom) {
        set("blocks", moveTo(form.blocks, dragFrom, to));
        setKeys((k) => moveTo(k, dragFrom, to));
        setActiveBlock(to);
      }
    }
    endDrag();
  };
  const nextKey = useRef(0);
  const freshKeys = (n: number) => Array.from({ length: n }, () => nextKey.current++);
  useEffect(() => { setKeys((k) => (k.length === form.blocks.length ? k : freshKeys(form.blocks.length))); }, [form.blocks.length]);

  useEffect(() => {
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
    setForm({ ...toForm(), title: t.title, theme: t.theme, seoDescription: t.seoDescription, blocks: withCoreBlocks(structuredClone(t.blocks)) });
    setPicked(true);
  }

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    if (busy) return;
    setMessage(null); setErrors({}); setBlockErrors({ general: [], issues: [] });
    // Thiếu trường bắt buộc: báo ngay ở đúng ô, chưa gửi lên máy chủ.
    const pageErrors: Record<string, string> = form.title.trim() ? {} : { title: "bắt buộc" };
    const missing = checkRequired(form.blocks);
    if (Object.keys(pageErrors).length || missing.length) {
      setErrors(pageErrors);
      setBlockErrors({ general: [], issues: missing });
      setMessage(summarize(pageErrors, missing, form.blocks));
      setJump((n) => n + 1);
      return;
    }
    // Đoạn chữ mẫu chưa sửa thì không cho bật hiển thị (vẫn lưu nháp được).
    const leftovers = placeholderBlocks(form.blocks);
    if (form.isPublished && leftovers.length) {
      setBlockErrors({ general: [], issues: leftovers.map((i) => ({ block: i, path: "", message: "Còn đoạn chữ mẫu \"Sửa đoạn này\": viết lại trước khi bật hiển thị." })) });
      setMessage("Chưa lưu: còn đoạn chữ mẫu chưa sửa. Sửa lại, hoặc tắt \"Đang hiện\" để lưu nháp.");
      setJump((n) => n + 1);
      return;
    }
    setBusy(true);
    const body = {
      title: form.title.trim(), theme: form.theme, seoDescription: form.seoDescription.trim(), coverImageUrl: form.coverImageUrl.trim(),
      backgroundImageUrl: form.backgroundImageUrl.trim(), backgroundOpacity: form.backgroundOpacity, isPublished: form.isPublished, blocks: blocksForSave(form.blocks),
    };
    try {
      const r = isNew ? await adm<AdminLandingPage>("/landing-pages", { method: "POST", body }) : await adm<AdminLandingPage>(`/landing-pages/${id}`, { method: "PATCH", body });
      setSaved(r.data); setForm(toForm(r.data));
      // Lưu xong về danh sách. Trang đang hiện vừa lưu tự lên mục Sự kiện của menu.
      notify(r.data.isPublished ? "Đã lưu, trang đang hiện trên menu Sự kiện" : "Đã lưu bản nháp");
      navigate("/admin/landing-pages");
    } catch (e) {
      const pageErrors = fieldErrors(e);
      delete pageErrors.blocks;
      setErrors(pageErrors);
      let parsed: { general: string[]; issues: BlockIssue[] } = { general: [], issues: [] };
      if (e instanceof ApiError && Array.isArray(e.details)) {
        const d = (e.details as Array<{ field?: string; messages?: string[] }>).find((x) => x.field === "blocks");
        if (d?.messages) parsed = parseBlockIssues(d.messages, form.blocks);
      }
      setBlockErrors(parsed);
      const hasMarks = Object.keys(pageErrors).length > 0 || parsed.issues.length > 0 || parsed.general.length > 0;
      setMessage(hasMarks ? summarize(pageErrors, parsed.issues, form.blocks) : describeError(e));
      if (hasMarks) setJump((n) => n + 1);
    } finally { setBusy(false); }
  }

  const setTitle = (title: string) => setForm((f) => ({ ...f, title }));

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
    <div className={`ad-lp-layout${dragFrom !== null ? " is-drag-preview" : ""}`}>
    <form ref={formRef} className="ad-lp-editor" onSubmit={submit} noValidate>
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
          <Field label="Chủ đề màu" error={errors.theme} hint="Đổi màu nút, tiêu đề và nền của trang theo dịp; Màu thương hiệu giữ như cửa hàng.">
            <select value={form.theme} onChange={(e) => set("theme", e.target.value as LandingTheme)}>
              {LANDING_THEMES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </Field>
        </div>
        {/* Đường dẫn do hệ thống tự sinh từ tên trang lúc tạo và giữ nguyên khi sửa (link đã chia sẻ không hỏng). */}
        <p className="ad-lp-url">
          {saved ? <>Link trang: <code>{window.location.origin}/landing/{saved.slug}</code></> : "Link trang được tạo tự động theo tên trang khi lưu."}
        </p>
        <Field label="Mô tả khi chia sẻ" error={errors.seoDescription} hint="Hiện trên Google, Facebook, Zalo khi gửi link (tối đa 300 ký tự).">
          <textarea rows={2} value={form.seoDescription} maxLength={300} onChange={(e) => set("seoDescription", e.target.value)} />
        </Field>
        <ImageField label="Ảnh khi chia sẻ" value={form.coverImageUrl} onChange={(v) => set("coverImageUrl", v)} error={errors.coverImageUrl} maxSide={1200} aspect="16:9" hint="Không bắt buộc. Ảnh ngang 16:9." />
        <ImageField label="Ảnh nền trang" value={form.backgroundImageUrl} onChange={(v) => set("backgroundImageUrl", v)} error={errors.backgroundImageUrl} maxSide={1920} aspect="16:9" />
        {form.backgroundImageUrl.trim() && (
          <Field label="Độ đậm nền" error={errors.backgroundOpacity}>
            <select value={form.backgroundOpacity} onChange={(e) => set("backgroundOpacity", Number(e.target.value))}>
              {!BACKGROUND_OPACITIES.some((o) => o.value === form.backgroundOpacity) && <option value={form.backgroundOpacity}>{form.backgroundOpacity}%</option>}
              {BACKGROUND_OPACITIES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Field>
        )}
        <label className="ad-check"><input type="checkbox" checked={form.isPublished} onChange={(e) => set("isPublished", e.target.checked)} /> Đang hiện (khách mở được link)</label>
      </section>

      <h2 className="ad-lp-blocks-title">Các khối ({form.blocks.length})</h2>
      {blockErrors.general.length > 0 && <p className="ad-error" role="alert">{blockErrors.general.join(" · ")}</p>}
      {form.blocks.length === 0 && <p className="ad-muted">Chưa có khối nào. Thêm khối ở bên dưới.</p>}
      {(() => { const cores = coreBlockIndexes(form.blocks); return form.blocks.map((b, i) => {
        const mine = blockErrors.issues.filter((x) => x.block === i);
        const errs = mine.length ? mine.map(describeIssue) : undefined;
        const errorAt = (path: string) => mine.find((x) => x.path === path)?.message;
        // Khối chính (khối đầu của mỗi loại Banner, Giới thiệu, Danh mục, Sản phẩm): kéo đổi chỗ được, không xóa được.
        const core = cores.has(i);
        return (
          <section key={keys[i] ?? `i${i}`} aria-label={`Khối ${i + 1}: ${BLOCK_INFO[b.type].label}`}
            className={`ad-card ad-lp-section${errs ? " invalid" : ""}${activeBlock === i ? " is-active" : ""}${dragFrom !== null ? " is-compact" : ""}${dragFrom === i ? " is-dragging" : ""}${dropAt?.index === i && dragFrom !== null && dragFrom !== i ? (dropAt.after ? " drop-after" : " drop-before") : ""}`}
            onFocusCapture={() => setActiveBlock(i)} onMouseDown={() => setActiveBlock(i)}
            draggable={grab === i}
            data-block={i}
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", String(i));
              // Ảnh kéo chỉ là dòng tên khối; thu gọn các khối ngay sau đó (đổi DOM ngay trong dragstart dễ làm hủy lượt kéo).
              const head = e.currentTarget.querySelector(".ad-lp-block-head");
              if (head) e.dataTransfer.setDragImage(head, 24, 16);
              setTimeout(() => setDragFrom(i), 0);
            }}
            onDragOver={(e) => {
              if (dragFrom === null) return;
              const r = e.currentTarget.getBoundingClientRect();
              const after = e.clientY > r.top + r.height / 2;
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              if (dropAt?.index !== i || dropAt.after !== after) setDropAt({ index: i, after });
            }}
            onDrop={(e) => { e.preventDefault(); dropBlock(); }}
            onDragEnd={endDrag}>
            <div className="ad-lp-block-head">
              <div className="ad-lp-block-title">
                <span className="ad-lp-grip" title="Kéo để đổi chỗ khối" aria-hidden="true" onPointerDown={() => setGrab(i)}><AdIcon name="grip" size={18} /></span>
                <h3>{i + 1}. {core ? CORE_LABELS[b.type] : BLOCK_INFO[b.type].label}</h3>
                <small className="ad-muted">{BLOCK_INFO[b.type].hint}</small>
              </div>
                <div className="ad-row-actions">
                  <IconButton icon="up" label={`Đưa khối ${i + 1} lên`} disabled={i === 0} onClick={() => { set("blocks", moveItem(form.blocks, i, -1)); setKeys((k) => moveItem(k, i, -1)); }} />
                  <IconButton icon="down" label={`Đưa khối ${i + 1} xuống`} disabled={i === form.blocks.length - 1} onClick={() => { set("blocks", moveItem(form.blocks, i, 1)); setKeys((k) => moveItem(k, i, 1)); }} />
                  {!core && <IconButton icon="trash" label={`Xóa khối ${i + 1}`} tone="danger" onClick={() => setRemoving(i)} />}
                </div>
            </div>
            {errs && <ul className="ad-error ad-lp-errors" role="alert">{errs.map((m, j) => <li key={j}>{m}</li>)}</ul>}
            <div className="ad-lp-block-body"><div className="ad-lp-block-grid">
              <div className="ad-lp-block-fields"><PageIdCtx.Provider value={isNew ? null : id}><PageThemeCtx.Provider value={form.theme}><PageBlocksCtx.Provider value={pageBlocks}><BlockFields block={b} onChange={(nb) => setBlock(i, nb)} errorAt={errorAt} /></PageBlocksCtx.Provider></PageThemeCtx.Provider></PageIdCtx.Provider></div>
              <LandingBlockPreview block={b} isFirstHero={i === form.blocks.findIndex((x) => x.type === "hero")} theme={form.theme} source={productSource} />
            </div></div>
          </section>
        );
      }); })()}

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
            setBlockErrors({ general: [], issues: [] });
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
      {dragFrom !== null && (() => {
        // Thứ tự nếu thả ở chỗ đang trỏ (chưa trỏ chỗ nào thì giữ thứ tự hiện tại).
        const to = dropAt ? dropIndex(dragFrom, dropAt.index, dropAt.after) : dragFrom;
        return <LandingDragPreview title={form.title} theme={form.theme} background={background} blocks={moveTo(form.blocks, dragFrom, to)} highlight={to} source={productSource} />;
      })()}
      {showPreview && (() => {
        const cores = coreBlockIndexes(form.blocks);
        // Xem cả trang kiêm chỗ sắp xếp: kéo thả danh sách khối bên trái, trang bên phải đổi theo.
        const order = <LandingBlockOrder names={form.blocks.map((b, i) => (cores.has(i) ? CORE_LABELS[b.type] : BLOCK_INFO[b.type].label))} active={activeBlock}
          onPick={setActiveBlock} onMove={(from, to) => { set("blocks", moveTo(form.blocks, from, to)); setKeys((k) => moveTo(k, from, to)); }}
          canRemove={(i) => !cores.has(i)} onRemove={setRemoving} />;
        return <LandingLivePreview title={form.title} theme={form.theme} background={background} blocks={form.blocks} focusIndex={activeBlock} onClose={() => setShowPreview(false)} sidebar={order} />;
      })()}
    </div>
    </WishlistProvider></CartProvider>
  );
}
