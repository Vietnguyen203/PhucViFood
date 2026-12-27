import { Fragment, useState } from "react";
import { formatVnd, parseMoney, parseThousands } from "../lib/money";
import { discountProblem, originalFromDiscount, parsePercent } from "../lib/admin/pricing";
import { groupByCategory } from "../lib/admin/productGroups";
import { STOCK_REASON_LABEL, type AdminCategory, type AdminLandingPage, type AdminProduct, type StockMovement } from "../lib/admin/types";
import { ApiError } from "../lib/api";
import { COMBO_MAX_ITEMS, comboDraftProblem, comboRetailTotal, comboSummary, toggleComboLine, type ComboDraftLine } from "../lib/combo";
import { useAdmin } from "./AdminContext";
import { IconButton } from "./icons";
import { DescriptionField } from "./DescriptionField";
import { WithFormatGuide } from "./FormatGuide";
import { GalleryField } from "./GalleryField";
import { VideoLinksField } from "./VideoLinksField";
import { MAX_VARIANTS, VariantsEditor } from "./VariantsEditor";
import { completeGroups, draftsFromProduct, optionsProblem, type VariantDraft } from "../lib/variants";
import type { ProductOption } from "../lib/types";
import { galleryProblem } from "../lib/productGallery";
import { MAX_QUANTITY_DISCOUNTS, parseDrafts, quantityDiscountsProblem, type QuantityDiscountDraft } from "../lib/quantityDiscount";
import { ImageField } from "./ImageField";
import { ExportButton } from "./ExportButton";
import { productColumns } from "../lib/admin/exportColumns";
import { useStockTracking } from "../lib/stockTracking";
import { Badge, ConfirmModal, ErrorBox, Field, FilterBar, FormModal, Loading, Modal, Pager, SortHeader, fmtDateTime, useAction, useList, useListFilters } from "./ui";

const EMPTY = { categoryId: "", landingPageId: "", name: "", unit: "", price: "", discount: "", imageUrl: "", galleryUrls: [] as string[], videoUrls: [] as string[], qtyDiscounts: [] as QuantityDiscountDraft[], description: "", stockQuantity: "0", isVisible: true, isFeatured: false, isCombo: false, comboLines: [] as ComboDraftLine[], options: [] as ProductOption[], variants: [] as VariantDraft[] };
type Form = typeof EMPTY;

function toForm(p: AdminProduct): Form {
  return { categoryId: p.categoryId ?? "", landingPageId: p.landingPageId ?? "", name: p.name, unit: p.unit ?? "", price: formatPriceInput(p.price), discount: (p.discountPercent ?? 0) > 0 ? String(p.discountPercent) : "", imageUrl: p.imageUrl ?? "", galleryUrls: p.galleryUrls ?? [], videoUrls: p.videoUrls ?? [], qtyDiscounts: (p.quantityDiscounts ?? []).map((t) => ({ minQuantity: String(t.minQuantity), percent: String(t.percent) })), description: p.description ?? "", stockQuantity: String(p.stockQuantity), isVisible: p.isVisible, isFeatured: p.isFeatured, isCombo: p.isCombo, comboLines: (p.comboItems ?? []).map((i) => ({ productId: i.productId, quantity: String(i.quantity) })), options: p.options ?? [], variants: draftsFromProduct(p.options ?? [], p.variants ?? [], formatPriceInput) };
}

/** Giá hiển thị trong ô khi sửa: viết đủ dấu chấm nghìn (339.000) để ô hiểu là số đầy đủ, không nhân thêm 1.000. */
const formatPriceInput = (n: number) => new Intl.NumberFormat("vi-VN").format(n);

/** Ô nhập kèm ghi chú nhỏ ở mép phải (vd số tiền đã hiểu được), giúp biết hệ thống đọc số mình gõ ra sao. */
function NoteInput({ note, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { note?: string }) {
  return (
    <div className="ad-note-input">
      <input {...props} />
      {note && <span aria-live="polite">{note}</span>}
    </div>
  );
}

/** Lỗi ở bảng tổ hợp: có nhóm mà không tổ hợp nào bán, quá nhiều tổ hợp, giá trống hoặc sai, giá gốc thấp hơn giá bán. */
function variantsProblem(drafts: VariantDraft[]): string | null {
  if (drafts.length === 0) return null;
  const sold = drafts.filter((d) => d.enabled);
  if (sold.length === 0) return "Cần tick bán ít nhất một tổ hợp, hoặc xóa các nhóm phân loại.";
  if (sold.length > MAX_VARIANTS) return `Tối đa ${MAX_VARIANTS} tổ hợp đang bán.`;
  for (const d of sold) {
    const label = d.optionValues.join(" / ");
    const price = parseThousands(d.price);
    if (!price || !Number.isFinite(price)) return `Nhập giá bán cho "${label}".`;
    if (d.originalPrice.trim()) {
      const o = parseThousands(d.originalPrice);
      if (!o || !Number.isFinite(o) || o < price) return `Giá gốc của "${label}" phải từ giá bán trở lên.`;
    }
    if (d.sku.trim() && !/^[A-Za-z0-9._-]{1,50}$/.test(d.sku.trim())) return `SKU của "${label}" chỉ gồm chữ không dấu, số, dấu chấm, gạch ngang, gạch dưới.`;
  }
  return null;
}

/** Số nguyên không âm từ ô nhập; rỗng → undefined, không hợp lệ → NaN (để backend báo lỗi rõ ràng thay vì gửi sai). */
const intOrUndef = parseMoney;

/**
 * Phiếu chọn món cho combo: danh sách sản phẩm lẻ (không có combo khác) kèm ô tick; món đã tick có ô số lượng.
 * Có ô tìm nhanh theo tên; hiện tổng giá lẻ để đặt giá combo cho hợp lý.
 */
function ComboItemsEditor({ selfId, lines, onChange, error }: { selfId?: string; lines: ComboDraftLine[]; onChange: (v: ComboDraftLine[]) => void; error?: string }) {
  const options = useList<AdminProduct>("/products", { pageSize: 100, sort: "name", filters: { isCombo: "false" } });
  const [q, setQ] = useState("");
  const products = (options.data?.items ?? []).filter((p) => p.id !== selfId);
  const byId = new Map(products.map((p) => [p.id, p]));
  const picked = new Map(lines.map((l) => [l.productId, l]));
  const total = comboRetailTotal(lines, (id) => byId.get(id)?.price);
  const full = lines.length >= COMBO_MAX_ITEMS;
  const needle = q.trim().toLowerCase();
  const shown = needle ? products.filter((p) => p.name.toLowerCase().includes(needle)) : products;
  // Món đã lưu nhưng nay không còn trong danh sách chọn (đã xóa, hoặc đã thành combo): vẫn hiện để bỏ tick được.
  const missing = lines.filter((l) => !byId.has(l.productId));
  const setQty = (id: string, quantity: string) => onChange(lines.map((l) => (l.productId === id ? { ...l, quantity } : l)));
  const row = (id: string, name: string, meta: string) => {
    const line = picked.get(id);
    return (
      <li key={id} className={line ? "is-picked" : undefined}>
        <label>
          <input type="checkbox" checked={!!line} disabled={!line && full} onChange={(e) => onChange(toggleComboLine(lines, id, e.target.checked))} />
          <span><b>{name}</b><small>{meta}</small></span>
        </label>
        {line && (
          <span className="ad-combo-qty">
            ×<input aria-label={`Số lượng ${name}`} value={line.quantity} onChange={(e) => setQty(id, e.target.value.replace(/\D/g, ""))} inputMode="numeric" maxLength={2} />
          </span>
        )}
      </li>
    );
  };
  return (
    <fieldset className="ad-combo">
      <legend>Món trong combo * <span className="ad-muted">(đã chọn {lines.length}/{COMBO_MAX_ITEMS})</span></legend>
      <input className="ad-combo-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm sản phẩm theo tên..." aria-label="Tìm sản phẩm để thêm vào combo" />
      {options.error ? <ErrorBox error={options.error} onRetry={options.reload} />
        : options.loading && !options.data ? <p className="ad-muted">Đang tải danh sách sản phẩm...</p>
        : (
          <ul className="ad-combo-list">
            {missing.map((l) => row(l.productId, "Sản phẩm đã xóa hoặc không còn chọn được", "Bỏ tick để gỡ khỏi combo"))}
            {shown.map((p) => row(p.id, p.name, [p.unit, formatVnd(p.price), p.isVisible ? null : "đang ẩn"].filter(Boolean).join(" · ")))}
            {shown.length === 0 && <li className="ad-muted">{products.length ? "Không có sản phẩm khớp tên này." : "Chưa có sản phẩm lẻ nào để ghép combo."}</li>}
          </ul>
        )}
      {total !== null && <p className="ad-info">Tổng giá lẻ các món: <b>{formatVnd(total)}</b>. Giá bán combo đặt ở ô "Giá bán" phía trên.</p>}
      {error && <p className="ad-error" role="alert">{error}</p>}
    </fieldset>
  );
}

/** Bậc giảm theo số lượng: mua từ X (gộp mọi phân loại) giảm Y% mỗi món. */
function QuantityDiscountsEditor({ value, onChange, error }: { value: QuantityDiscountDraft[]; onChange: (v: QuantityDiscountDraft[]) => void; error?: string }) {
  const patch = (i: number, k: keyof QuantityDiscountDraft, v: string) => onChange(value.map((d, j) => (j === i ? { ...d, [k]: v } : d)));
  return (
    <fieldset className="ad-combo">
      <legend>Mua nhiều giảm giá <span className="ad-muted">({value.length}/{MAX_QUANTITY_DISCOUNTS})</span></legend>
      {value.map((d, i) => (
        <div key={i} className="ad-qty-tier">
          <label>Mua từ <input value={d.minQuantity} onChange={(e) => patch(i, "minQuantity", e.target.value)} inputMode="numeric" placeholder="3" aria-label={`Bậc ${i + 1}: số lượng tối thiểu`} /></label>
          <label>giảm <input value={d.percent} onChange={(e) => patch(i, "percent", e.target.value)} inputMode="numeric" placeholder="10" aria-label={`Bậc ${i + 1}: phần trăm giảm`} /> %</label>
          <button type="button" className="ad-icon-btn danger" aria-label={`Xóa bậc ${i + 1}`} title="Xóa bậc" onClick={() => onChange(value.filter((_, j) => j !== i))}>×</button>
        </div>
      ))}
      {value.length < MAX_QUANTITY_DISCOUNTS && (
        <button type="button" className="ad-btn small" onClick={() => onChange([...value, { minQuantity: "", percent: "" }])}>+ Thêm bậc</button>
      )}
      {error && <p className="ad-error" role="alert">{error}</p>}
    </fieldset>
  );
}

/** Form sản phẩm. `combo`: tạo combo / set quà mới (nút riêng); khi sửa thì theo loại của sản phẩm đang sửa. */
function ProductForm({ product, combo = false, categories, showStock, onClose, onSaved }: { product?: AdminProduct; combo?: boolean; categories: AdminCategory[]; showStock: boolean; onClose: () => void; onSaved: () => void }) {
  const { adm, notify } = useAdmin();
  const [f, setF] = useState<Form>(product ? toForm(product) : { ...EMPTY, isCombo: combo });
  const landings = useList<AdminLandingPage>("/landing-pages", { pageSize: 100, sort: "-createdAt" });
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const noun = f.isCombo ? "combo / set quà" : "sản phẩm";
  return (
    <FormModal title={product ? `Sửa ${noun}` : f.isCombo ? "Tạo combo / set quà" : "Thêm sản phẩm"} wide onClose={onClose}
      onSubmit={async () => {
        const price = parseThousands(f.price);
        const problem = discountProblem(f.discount);
        if (problem) throw new ApiError(400, "VALIDATION_FAILED", problem, [{ field: "originalPrice", messages: [problem] }]); // hiện ngay dưới ô Giảm giá
        const comboProblem = f.isCombo ? comboDraftProblem(f.comboLines) : null;
        if (comboProblem) throw new ApiError(400, "VALIDATION_FAILED", comboProblem, [{ field: "comboItems", messages: [comboProblem] }]);
        const gallery = galleryProblem(f.galleryUrls);
        if (gallery) throw new ApiError(400, "VALIDATION_FAILED", gallery, [{ field: "galleryUrls", messages: [gallery] }]);
        // Phân loại: chỉ gửi nhóm đã đủ và tổ hợp có tick bán; kiểm tra trước để báo lỗi ngay trong khối.
        const optProblem = f.isCombo ? null : optionsProblem(f.options) ?? variantsProblem(f.variants);
        if (optProblem) throw new ApiError(400, "VALIDATION_FAILED", optProblem, [{ field: "variants", messages: [optProblem] }]);
        const qtyProblem = quantityDiscountsProblem(f.qtyDiscounts);
        if (qtyProblem) throw new ApiError(400, "VALIDATION_FAILED", qtyProblem, [{ field: "quantityDiscounts", messages: [qtyProblem] }]);
        const pct = parsePercent(f.discount);
        // Không đổi giá bán và % giảm thì giữ nguyên giá gốc đã lưu (tránh lệch do làm tròn); ngược lại tính lại từ % giảm.
        const untouched = !!product && f.price === toForm(product).price && f.discount === toForm(product).discount;
        const originalPrice: number | null | undefined = untouched
          ? product.originalPrice ?? null
          : pct > 0 && price !== undefined ? originalFromDiscount(price, pct) : product ? null : undefined;
        const body: Record<string, unknown> = {
          // Danh mục là tùy chọn: để trống khi tạo thì không gửi; khi sửa gửi null để bỏ sản phẩm khỏi danh mục.
          categoryId: f.categoryId || (product ? null : undefined), landingPageId: f.landingPageId || (product ? null : undefined), name: f.name.trim(), price, isVisible: f.isVisible, isFeatured: f.isFeatured,
          unit: f.unit.trim() || undefined, description: f.description.trim() || undefined,
          originalPrice,
          // Sửa: bỏ trống ảnh nghĩa là gỡ ảnh (gửi null); tạo mới thì bỏ qua trường.
          imageUrl: f.imageUrl.trim() || (product ? null : undefined),
          // Ảnh phụ: gửi đủ danh sách (thay toàn bộ, [] là gỡ hết).
          galleryUrls: f.galleryUrls,
          videoUrls: f.videoUrls,
          quantityDiscounts: parseDrafts(f.qtyDiscounts),
        };
        // Combo: gửi đủ danh sách món (thay toàn bộ). Tắt combo: backend tự xóa danh sách món.
        body.isCombo = f.isCombo;
        if (f.isCombo) body.comboItems = f.comboLines.filter((l) => l.productId).map((l) => ({ productId: l.productId, quantity: Number(l.quantity) }));
        else {
          // Gửi đủ nhóm và tổ hợp (thay toàn bộ; [] là bỏ phân loại). Combo không có phân loại.
          const sold = f.variants.filter((d) => d.enabled);
          const groups = sold.length ? completeGroups(f.options) : [];
          body.options = groups.map((g) => ({ name: g.name.trim(), values: g.values.filter((v) => v.name.trim()).map((v) => ({ name: v.name.trim(), ...(v.imageUrl ? { imageUrl: v.imageUrl } : {}) })) }));
          // Có phân loại thì giá sản phẩm = giá tổ hợp rẻ nhất (backend tự tính); ô Giá bán để trống vẫn lưu được.
          if (groups.length && body.price === undefined) body.price = Math.min(...sold.map((d) => parseThousands(d.price) ?? Infinity));
          body.variants = groups.length ? sold.map((d) => ({
            ...(d.id ? { id: d.id } : {}), optionValues: d.optionValues, price: parseThousands(d.price),
            ...(d.originalPrice.trim() ? { originalPrice: parseThousands(d.originalPrice) } : {}), ...(d.sku.trim() ? { sku: d.sku.trim() } : {}),
          })) : [];
        }
        if (!product) body.stockQuantity = intOrUndef(f.stockQuantity) ?? 0;
        if (product) await adm(`/products/${product.id}`, { method: "PATCH", body });
        else await adm("/products", { method: "POST", body });
        notify(product ? `Đã lưu ${noun}` : f.isCombo ? "Đã tạo combo / set quà" : "Đã thêm sản phẩm");
        onSaved();
      }}>
      {(err) => (
        <>
          {/* Bố cục hai cột đều nhau, các ô cùng chiều cao (không có chú thích dưới ô để các hàng thẳng hàng). */}
          <div className="ad-grid2 ad-form-balanced">
            <Field label={f.isCombo ? "Tên combo / set quà *" : "Tên sản phẩm *"} error={err.name}><input value={f.name} onChange={(e) => set("name", e.target.value)} maxLength={200} autoFocus placeholder={f.isCombo ? "Vd: Set quà Tết Phúc Vị" : undefined} /></Field>
            <Field label="Danh mục" error={err.categoryId}>
              <select value={f.categoryId} onChange={(e) => set("categoryId", e.target.value)}>
                <option value="">Không thuộc danh mục nào</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            <Field label="Hiển thị tại" error={err.landingPageId}>
              <select value={f.landingPageId} onChange={(e) => set("landingPageId", e.target.value)}>
                <option value="">Cửa hàng chung</option>
                {(landings.data?.items ?? []).map((l) => <option key={l.id} value={l.id}>Landing: {l.title}{l.isPublished ? "" : " (đang tắt)"}</option>)}
              </select>
            </Field>
            <Field label="Giá bán (VND) *" error={err.price}>
              <NoteInput value={f.price} onChange={(e) => set("price", e.target.value)} inputMode="decimal" placeholder="Gõ 339 là 339.000 ₫"
                note={Number.isFinite(parseThousands(f.price)) && parseThousands(f.price) ? `= ${formatVnd(parseThousands(f.price)!)}` : undefined} />
            </Field>
            <Field label="Giảm giá (%)" error={err.originalPrice}>
              <NoteInput value={f.discount} onChange={(e) => set("discount", e.target.value)} inputMode="decimal" placeholder="Để trống nếu không giảm"
                note={(() => { const p = parseThousands(f.price); const o = p ? originalFromDiscount(p, parsePercent(f.discount)) : null; return o ? `giá gốc ${formatVnd(o)}` : undefined; })()} />
            </Field>
            <Field label="Đơn vị" error={err.unit}><input value={f.unit} onChange={(e) => set("unit", e.target.value)} maxLength={50} placeholder="kg, gói, hộp..." /></Field>
            {showStock && (product
              ? <Field label="Tồn kho hiện tại"><input value={String(product.stockQuantity)} readOnly disabled title='Đổi tồn kho bằng "Điều chỉnh kho" để có ghi chú trong sổ kho' /></Field>
              : <Field label="Tồn kho ban đầu" error={err.stockQuantity}><input value={f.stockQuantity} onChange={(e) => set("stockQuantity", e.target.value)} inputMode="numeric" /></Field>)}
          </div>
          <QuantityDiscountsEditor value={f.qtyDiscounts} onChange={(v) => set("qtyDiscounts", v)} error={err.quantityDiscounts} />
          <ImageField label="Ảnh chính" value={f.imageUrl} onChange={(v) => set("imageUrl", v)} error={err.imageUrl} aspect="1:1" hint="Ảnh hiện ở thẻ sản phẩm, giỏ hàng và đầu trang sản phẩm. PNG, JPEG hoặc WebP." />
          <GalleryField value={f.galleryUrls} onChange={(v) => set("galleryUrls", v)} error={err.galleryUrls} />
          <VideoLinksField value={f.videoUrls} onChange={(v) => set("videoUrls", v)} error={err.videoUrls} />
          {/* Mô tả sản phẩm hiển thị gạch đầu dòng, đậm, nghiêng, gạch chân (tiêu đề là ô riêng của từng khối; chưa có link, danh sách số). */}
          <WithFormatGuide kinds={["bullet", "bold", "italic", "underline"]}><DescriptionField value={f.description} onChange={(v) => set("description", v)} error={err.description} /></WithFormatGuide>
          <label className="ad-check ad-switch"><input type="checkbox" role="switch" checked={f.isVisible} onChange={(e) => set("isVisible", e.target.checked)} /> Hiển thị cho khách</label>
          {/* Combo tạo bằng nút "Tạo combo / set quà" riêng; tick món ở phiếu dưới. Combo hiện ở khối "Set quà & combo" trang chủ. */}
          {!f.isCombo && <VariantsEditor options={f.options} variants={f.variants} defaultPrice={f.price} error={err.variants ?? err.options}
            onChange={(options, variants) => setF((x) => ({ ...x, options, variants }))} />}
          {f.isCombo && <ComboItemsEditor selfId={product?.id} lines={f.comboLines} onChange={(v) => set("comboLines", v)} error={err.comboItems} />}
          <label className="ad-check ad-switch"><input type="checkbox" role="switch" checked={f.isFeatured} onChange={(e) => set("isFeatured", e.target.checked)} /> Sản phẩm nổi bật (hiện ở khối "Sản phẩm nổi bật" trang chủ)</label>
          {product && showStock && <p className="ad-muted">Muốn đổi tồn kho, dùng "Điều chỉnh kho" ở danh sách để có ghi chú trong sổ kho.</p>}
        </>
      )}
    </FormModal>
  );
}

function StockAdjustModal({ product, onClose, onSaved }: { product: AdminProduct; onClose: () => void; onSaved: () => void }) {
  const { adm, notify } = useAdmin();
  const [delta, setDelta] = useState("");
  const [note, setNote] = useState("");
  return (
    <FormModal title={`Điều chỉnh kho: ${product.name}`} onClose={onClose}
      onSubmit={async () => {
        await adm(`/products/${product.id}/stock-adjustments`, { method: "POST", body: { delta: Number(delta), note: note.trim() } });
        notify("Đã điều chỉnh tồn kho");
        onSaved();
      }}>
      {(err) => (
        <>
          <p>Tồn kho hiện tại: <b>{product.stockQuantity}</b></p>
          <Field label="Số lượng thay đổi *" error={err.delta} hint="Số dương để nhập thêm, số âm để trừ (vd -5). Không được làm tồn kho âm."><input value={delta} onChange={(e) => setDelta(e.target.value)} inputMode="numeric" autoFocus /></Field>
          {delta !== "" && Number.isInteger(Number(delta)) && <p className="ad-info">Tồn kho sau điều chỉnh: <b>{product.stockQuantity + Number(delta)}</b></p>}
          <Field label="Lý do *" error={err.note}><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={255} placeholder="Nhập hàng, kiểm kê, hàng hỏng..." /></Field>
        </>
      )}
    </FormModal>
  );
}

function MovementsModal({ product, onClose }: { product: AdminProduct; onClose: () => void }) {
  const [page, setPage] = useState(1);
  const list = useList<StockMovement>(`/products/${product.id}/stock-movements`, { page, pageSize: 15, sort: "-createdAt" });
  return (
    <Modal title={`Sổ kho: ${product.name}`} wide onClose={onClose}>
      <ErrorBox error={list.error} onRetry={list.reload} />
      <Loading loading={list.loading} empty={!list.loading && !list.error && list.data?.items.length === 0} />
      {list.data && list.data.items.length > 0 && (
        <div className="ad-table-wrap">
          <table className="ad-table">
            <thead><tr><th>Thời điểm</th><th>Lý do</th><th className="num">Thay đổi</th><th>Ghi chú</th></tr></thead>
            <tbody>
              {list.data.items.map((m) => (
                <tr key={m.id}>
                  <td>{fmtDateTime(m.createdAt)}</td>
                  <td>{STOCK_REASON_LABEL[m.reason] ?? m.reason}</td>
                  <td className="num"><b style={{ color: m.delta < 0 ? "#c0392b" : "#1d6a23" }}>{m.delta > 0 ? `+${m.delta}` : m.delta}</b></td>
                  <td>{m.note ?? (m.orderId ? "Theo đơn hàng" : "")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager meta={list.data?.meta} onPage={setPage} />
    </Modal>
  );
}

export default function ProductsPage() {
  const { adm } = useAdmin();
  const fl = useListFilters({ q: "", categoryId: "", isVisible: "", isFeatured: "", isCombo: "", lowStock: "" });
  // Đang tắt quản lý tồn kho (Cấu hình bán hàng) thì ẩn mọi chỗ về tồn kho; chưa biết thì vẫn hiện.
  const showStock = useStockTracking() !== false;
  const cats = useList<AdminCategory>("/categories", { pageSize: 100, sort: "sortOrder" });
  const categories = cats.data?.items ?? [];
  const query = {
    sort: fl.sort ?? "-createdAt", q: fl.applied.q,
    filters: { categoryId: fl.applied.categoryId, isVisible: fl.applied.isVisible, isFeatured: fl.applied.isFeatured, isCombo: fl.applied.isCombo, stockQuantity: showStock && fl.applied.lowStock ? { lte: fl.applied.lowStock } : undefined },
  };
  const list = useList<AdminProduct>("/products", { ...query, page: fl.page, pageSize: fl.pageSize });
  const act = useAction(list.reload);
  const [edit, setEdit] = useState<AdminProduct | "new" | "newCombo" | null>(null);
  const [adjust, setAdjust] = useState<AdminProduct | null>(null);
  const [moves, setMoves] = useState<AdminProduct | null>(null);
  const [del, setDel] = useState<AdminProduct | null>(null);

  return (
    <>
      <div className="ad-head">
        <h1>Sản phẩm</h1>
        <div className="ad-row-actions">
          <ExportButton path="/products" query={query} sheet="Sản phẩm" filePrefix="san-pham" columns={showStock ? productColumns : productColumns.filter((c) => c.header !== "Tồn kho")} />
          <button className="ad-btn" onClick={() => setEdit("newCombo")}>+ Tạo combo / set quà</button>
          <button className="ad-btn primary" onClick={() => setEdit("new")}>+ Thêm sản phẩm</button>
        </div>
      </div>
      <FilterBar onApply={fl.apply} onReset={fl.reset}>
        <Field label="Tìm kiếm"><input value={fl.filters.q} onChange={(e) => fl.setField("q", e.target.value)} placeholder="Tên sản phẩm..." /></Field>
        <Field label="Danh mục">
          <select value={fl.filters.categoryId} onChange={(e) => fl.applyNow({ categoryId: e.target.value })}>
            <option value="">Tất cả</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Hiển thị">
          <select value={fl.filters.isVisible} onChange={(e) => fl.applyNow({ isVisible: e.target.value })}>
            <option value="">Tất cả</option><option value="true">Đang hiện</option><option value="false">Đang ẩn</option>
          </select>
        </Field>
        <Field label="Nổi bật">
          <select value={fl.filters.isFeatured} onChange={(e) => fl.applyNow({ isFeatured: e.target.value })}>
            <option value="">Tất cả</option><option value="true">Nổi bật</option><option value="false">Không nổi bật</option>
          </select>
        </Field>
        <Field label="Loại">
          <select value={fl.filters.isCombo} onChange={(e) => fl.applyNow({ isCombo: e.target.value })}>
            <option value="">Tất cả</option><option value="false">Sản phẩm lẻ</option><option value="true">Combo / set quà</option>
          </select>
        </Field>
        {showStock && <Field label="Tồn kho tối đa"><input value={fl.filters.lowStock} onChange={(e) => fl.setField("lowStock", e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="Hàng sắp hết, vd 10" title="Chỉ hiện sản phẩm có tồn kho không quá số này" /></Field>}
      </FilterBar>
      <ErrorBox error={list.error} onRetry={list.reload} />
      <Loading loading={list.loading && !list.data} empty={!list.loading && !list.error && list.data?.items.length === 0} />
      {list.data && list.data.items.length > 0 && (
        <div className="ad-table-wrap">
          <table className="ad-table">
            <thead>
              <tr>
                <th></th><SortHeader label="Sản phẩm" field="name" sort={fl.sort} onSort={fl.toggleSort} /><th>Danh mục</th>
                <SortHeader label="Giá" field="price" sort={fl.sort} onSort={fl.toggleSort} />{showStock && <SortHeader label="Tồn kho" field="stockQuantity" sort={fl.sort} onSort={fl.toggleSort} />}<th>Trạng thái</th><th></th>
              </tr>
            </thead>
            <tbody>
              {groupByCategory(list.data.items, categories).map((g) => (
                <Fragment key={g.key}>
                  <tr className="ad-day-row">
                    <th colSpan={showStock ? 7 : 6} scope="colgroup">
                      <span className="ad-day-head"><span>{g.label}</span><span className="ad-day-count">· {g.items.length} sản phẩm</span></span>
                    </th>
                  </tr>
                  {g.items.map((p) => (
                <tr key={p.id}>
                  <td>{p.imageUrl ? <img className="ad-thumb" src={p.imageUrl} alt="" /> : <div className="ad-thumb" />}</td>
                  <td><b>{p.name}</b><div className="ad-muted">{p.unit ?? "—"}</div>{p.landingPage && <div className="ad-muted">Landing: {p.landingPage.title}</div>}{p.isCombo && p.comboItems.length > 0 && <div className="ad-muted">Gồm: {comboSummary(p.comboItems)}</div>}{(p.variants?.length ?? 0) > 0 && <div className="ad-muted">{p.variants!.length} phân loại: {(p.options ?? []).map((o) => o.name).join(", ")}</div>}</td>
                  <td>{p.category?.name ?? "—"}</td>
                  <td>{formatVnd(p.price)}{p.originalPrice ? <div className="ad-muted"><s>{formatVnd(p.originalPrice)}</s> −{p.discountPercent}%</div> : null}</td>
                  {showStock && <td><Badge tone={p.stockQuantity === 0 ? "red" : p.stockQuantity <= 10 ? "amber" : "green"}>{p.stockQuantity}</Badge></td>}
                  <td>{p.isVisible && p.landingPage?.isPublished === false ? <Badge>Ẩn theo landing</Badge> : p.isVisible ? <Badge tone="green">Đang hiện</Badge> : <Badge>Đang ẩn</Badge>}{p.isFeatured && <div style={{ marginTop: 4 }}><Badge tone="amber">Nổi bật</Badge></div>}{p.isCombo && <div style={{ marginTop: 4 }}><Badge tone="blue">Combo</Badge></div>}</td>
                  <td className="actions">
                    <div className="ad-row-actions">
                      <IconButton icon="edit" label="Sửa sản phẩm" onClick={() => setEdit(p)} />
                      {showStock && <>
                        <IconButton icon="stock" label="Điều chỉnh kho" onClick={() => setAdjust(p)} />
                        <IconButton icon="ledger" label="Sổ kho" onClick={() => setMoves(p)} />
                      </>}
                      <IconButton icon={p.isVisible ? "eyeOff" : "eye"} label={p.isVisible ? "Ẩn sản phẩm" : "Hiện sản phẩm"} disabled={act.busy} onClick={() => void act.run(() => adm(`/products/${p.id}`, { method: "PATCH", body: { isVisible: !p.isVisible } }), p.isVisible ? "Đã ẩn sản phẩm" : "Đã hiện sản phẩm")} />
                      <IconButton icon="trash" label="Xóa sản phẩm" tone="danger" onClick={() => setDel(p)} />
                    </div>
                  </td>
                </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager meta={list.data?.meta} onPage={fl.setPage} />

      {edit && <ProductForm product={typeof edit === "string" ? undefined : edit} combo={edit === "newCombo"} categories={categories} showStock={showStock} onClose={() => setEdit(null)} onSaved={list.reload} />}
      {adjust && <StockAdjustModal product={adjust} onClose={() => setAdjust(null)} onSaved={list.reload} />}
      {moves && <MovementsModal product={moves} onClose={() => setMoves(null)} />}
      {del && (
        <ConfirmModal title="Xóa sản phẩm" danger confirmLabel="Xóa" onClose={() => setDel(null)}
          message={<>Xóa <b>{del.name}</b>? Sản phẩm biến mất khỏi cửa hàng; đơn cũ vẫn giữ nguyên tên và giá lúc đặt. Nếu chỉ muốn tạm ngừng bán, hãy dùng "Ẩn".</>}
          onConfirm={async () => { await adm(`/products/${del.id}`, { method: "DELETE" }); list.reload(); }} />
      )}
    </>
  );
}
