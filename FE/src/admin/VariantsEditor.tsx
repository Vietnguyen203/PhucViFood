import { useRef, useState } from "react";
import { describeError } from "../lib/api";
import { ACCEPTED_TYPES, fileProblem, prepareImage } from "../lib/imageUpload";
import { formatVnd, parseThousands } from "../lib/money";
import type { ProductOption } from "../lib/types";
import { completeGroups, rebuildVariants, renameInDrafts, variantLabel, type VariantDraft } from "../lib/variants";
import { useAdmin } from "./AdminContext";
import { ImageEditor } from "./ImageEditor";

/** Giới hạn khớp backend (catalog/src/products/variants.ts). */
export const MAX_OPTION_GROUPS = 5;
export const MAX_OPTION_VALUES = 30;
export const MAX_VARIANTS = 200;

/** Ảnh nhỏ của một giá trị (vd ảnh màu Tím): bấm để chọn ảnh từ máy, cắt vuông rồi tải lên; có nút gỡ. */
function ValueImage({ url, label, onChange }: { url: string | null; label: string; onChange: (url: string | null) => void }) {
  const { adm } = useAdmin();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  async function upload(f: File) {
    setFile(null); setBusy(true); setProblem(null);
    try {
      const blob = await prepareImage(f);
      const r = await adm<{ url: string }>("/products/images", { method: "POST", body: blob, timeoutMs: 60_000 });
      onChange(r.data.url);
    } catch (e) {
      setProblem(e instanceof Error && !("status" in e) ? e.message : describeError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <span className="ad-variant-image">
      <input ref={input} type="file" accept={ACCEPTED_TYPES.join(",") + ",image/*"} hidden
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; const bad = fileProblem(f); setProblem(bad); if (!bad) setFile(f); }} />
      <button type="button" className="ad-variant-thumb" disabled={busy} onClick={() => input.current?.click()}
        aria-label={url ? `Đổi ảnh ${label}` : `Thêm ảnh cho ${label}`} title={problem ?? (url ? "Đổi ảnh" : "Thêm ảnh (không bắt buộc)")}>
        {busy ? <small>...</small> : url ? <img src={url} alt="" /> : <span aria-hidden="true">+ Ảnh</span>}
      </button>
      {url && !busy && <button type="button" className="ad-link ad-variant-unimg" onClick={() => onChange(null)} aria-label={`Gỡ ảnh ${label}`}>Gỡ ảnh</button>}
      {problem && <small className="ad-variant-err" role="alert">{problem}</small>}
      {file && <ImageEditor file={file} aspect="1:1" allowSkip onApply={(f) => void upload(f)} onSkip={() => void upload(file)} onCancel={() => setFile(null)} />}
    </span>
  );
}

/** Nhắc admin còn thiếu gì để bảng giá từng loại hiện ra (bảng chỉ sinh từ nhóm có tên và có giá trị). */
function pendingHint(options: ProductOption[]): string {
  const named = (g: ProductOption) => !!g.name.trim();
  const valued = (g: ProductOption) => g.values.some((v) => v.name.trim());
  if (!options.some(named) && !options.some(valued))
    return "Gõ tên nhóm (vd Màu sắc) và tên từng giá trị (vd Tím, Đỏ); bảng nhập giá bán, giá gốc cho từng loại sẽ hiện ngay tại đây.";
  const noName = options.findIndex((g) => !named(g));
  if (noName >= 0) return `Đặt tên cho nhóm ${noName + 1} (vd Màu sắc) để hiện bảng nhập giá cho từng loại.`;
  const noValue = options.find((g) => !valued(g));
  if (noValue) return `Gõ tên ít nhất một giá trị cho nhóm "${noValue.name.trim()}" để hiện bảng nhập giá cho từng loại.`;
  return "Gõ tên nhóm và tên giá trị để hiện bảng nhập giá cho từng loại.";
}

/**
 * Phân loại sản phẩm (kiểu Shopee): admin tự đặt các nhóm (Màu sắc, Độ dày...), mỗi nhóm nhiều giá trị, giá trị có thể có ảnh riêng.
 * Bảng phía dưới tự sinh mọi tổ hợp; mỗi tổ hợp một giá, giá gốc và SKU riêng, bỏ tick tổ hợp không bán.
 * Giá hiện ở danh sách sản phẩm là giá tổ hợp rẻ nhất (backend tự tính).
 */
export function VariantsEditor({ options, variants, defaultPrice, onChange, error }: {
  options: ProductOption[];
  variants: VariantDraft[];
  /** Giá điền sẵn cho tổ hợp mới (ô Giá bán của sản phẩm). */
  defaultPrice: string;
  onChange: (options: ProductOption[], variants: VariantDraft[]) => void;
  error?: string;
}) {
  const [bulk, setBulk] = useState("");
  const setOptions = (next: ProductOption[], drafts = variants) => onChange(next, rebuildVariants(next, drafts, defaultPrice));
  const setGroup = (gi: number, g: ProductOption) => setOptions(options.map((x, i) => (i === gi ? g : x)));
  const setDraft = (idx: number, patch: Partial<VariantDraft>) => onChange(options, variants.map((d, i) => (i === idx ? { ...d, ...patch } : d)));
  // Vị trí của nhóm trong tổ hợp = thứ tự trong các nhóm đã đủ (nhóm đang gõ dở chưa có trong bảng).
  const complete = completeGroups(options);
  const enabled = variants.filter((d) => d.enabled).length;

  function renameValue(gi: number, vi: number, name: string) {
    const g = options[gi];
    const from = g.values[vi].name;
    const col = complete.indexOf(g);
    const next = options.map((x, i) => (i === gi ? { ...x, values: x.values.map((v, j) => (j === vi ? { ...v, name } : v)) } : x));
    setOptions(next, col >= 0 && from.trim() && name.trim() ? renameInDrafts(variants, col, from.trim(), name.trim()) : variants);
  }

  return (
    <fieldset className="ad-combo ad-variants">
      <legend>Phân loại <span className="ad-muted">(màu, cỡ, độ dày... không bắt buộc)</span></legend>
      {options.length === 0 && <p className="ad-muted">Sản phẩm chỉ có một loại thì bỏ qua phần này. Có nhiều loại với giá khác nhau thì thêm nhóm phân loại.</p>}

      {options.map((g, gi) => (
        <div className="ad-variant-group" key={gi}>
          <div className="ad-variant-group-head">
            <label className="ad-field">
              <span>Tên nhóm {gi + 1}</span>
              <input value={g.name} onChange={(e) => setGroup(gi, { ...g, name: e.target.value })} maxLength={50} placeholder="Vd: Màu sắc" />
            </label>
            <button type="button" className="ad-btn small" onClick={() => setOptions(options.filter((_, i) => i !== gi), variants.map((d) => {
              const col = complete.indexOf(g);
              return col >= 0 ? { ...d, optionValues: d.optionValues.filter((_, i) => i !== col) } : d;
            }))}>Xóa nhóm</button>
          </div>
          <ul className="ad-variant-values">
            {g.values.map((v, vi) => (
              <li key={vi}>
                <ValueImage url={v.imageUrl} label={v.name || `giá trị ${vi + 1}`}
                  onChange={(url) => setGroup(gi, { ...g, values: g.values.map((x, j) => (j === vi ? { ...x, imageUrl: url } : x)) })} />
                <input value={v.name} onChange={(e) => renameValue(gi, vi, e.target.value)} maxLength={50} placeholder="Vd: Tím"
                  aria-label={`Giá trị ${vi + 1} của nhóm ${g.name || gi + 1}`} />
                <button type="button" className="ad-link" onClick={() => setGroup(gi, { ...g, values: g.values.filter((_, j) => j !== vi) })}
                  aria-label={`Xóa giá trị ${v.name || vi + 1}`}>Xóa</button>
              </li>
            ))}
          </ul>
          <button type="button" className="ad-btn small" disabled={g.values.length >= MAX_OPTION_VALUES}
            onClick={() => setGroup(gi, { ...g, values: [...g.values, { name: "", imageUrl: null }] })}>+ Thêm giá trị</button>
        </div>
      ))}

      <button type="button" className="ad-btn" disabled={options.length >= MAX_OPTION_GROUPS} style={{ justifySelf: "start" }}
        onClick={() => setOptions([...options, { name: "", values: [{ name: "", imageUrl: null }] }])}>
        + Thêm nhóm phân loại{options.length >= MAX_OPTION_GROUPS ? ` (tối đa ${MAX_OPTION_GROUPS})` : ""}
      </button>

      {options.length > 0 && variants.length === 0 && (
        <div className="ad-variant-pending">
          <b>Giá bán từng loại</b>
          <p className="ad-muted" aria-live="polite">{pendingHint(options)}</p>
        </div>
      )}

      {variants.length > 0 && (
        <>
          <div className="ad-variant-bulk">
            <span>Giá cho {variants.length} tổ hợp (đang bán {enabled}).</span>
            <input value={bulk} onChange={(e) => setBulk(e.target.value)} inputMode="decimal" placeholder="Gõ 339 là 339.000 ₫" aria-label="Giá áp cho mọi tổ hợp" />
            <button type="button" className="ad-btn small" disabled={!parseThousands(bulk)}
              onClick={() => onChange(options, variants.map((d) => ({ ...d, price: bulk })))}>Áp cho tất cả</button>
          </div>
          {variants.length > MAX_VARIANTS && <p className="ad-error" role="alert">Quá nhiều tổ hợp ({variants.length}); tối đa {MAX_VARIANTS}. Bớt giá trị hoặc nhóm.</p>}
          <div className="ad-table-wrap">
            <table className="ad-table ad-variant-table">
              <thead><tr><th>Bán</th><th>Phân loại</th><th>Giá bán (VND) *</th><th>Giá gốc</th><th>SKU</th></tr></thead>
              <tbody>
                {variants.map((d, i) => {
                  const label = variantLabel(d.optionValues);
                  const price = parseThousands(d.price);
                  const orig = parseThousands(d.originalPrice);
                  return (
                    <tr key={label} className={d.enabled ? undefined : "is-off"}>
                      <td><input type="checkbox" checked={d.enabled} onChange={(e) => setDraft(i, { enabled: e.target.checked })} aria-label={`Bán ${label}`} /></td>
                      <td><b>{label}</b></td>
                      <td>
                        <input value={d.price} disabled={!d.enabled} onChange={(e) => setDraft(i, { price: e.target.value })} inputMode="decimal" aria-label={`Giá bán ${label}`} />
                        {d.enabled && price ? <small className="ad-muted">= {formatVnd(price)}</small> : null}
                      </td>
                      <td>
                        <input value={d.originalPrice} disabled={!d.enabled} onChange={(e) => setDraft(i, { originalPrice: e.target.value })} inputMode="decimal" placeholder="Không giảm" aria-label={`Giá gốc ${label}`} />
                        {d.enabled && orig ? <small className="ad-muted">= {formatVnd(orig)}</small> : null}
                      </td>
                      <td><input value={d.sku} disabled={!d.enabled} onChange={(e) => setDraft(i, { sku: e.target.value })} maxLength={50} aria-label={`SKU ${label}`} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="ad-info">Giá hiện ở danh sách và trang chủ là giá của tổ hợp rẻ nhất. Ô "Giá bán" phía trên chỉ dùng để điền sẵn cho tổ hợp mới.</p>
        </>
      )}
      {error && <p className="ad-error" role="alert">{error}</p>}
    </fieldset>
  );
}
