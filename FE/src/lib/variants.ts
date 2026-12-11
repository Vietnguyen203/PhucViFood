import type { Product, ProductOption, ProductVariant } from './types';

/** Lựa chọn đang chọn ở từng nhóm (null = chưa chọn), cùng thứ tự với product.options. */
export type Selection = Array<string | null>;

/** Sản phẩm có nhóm lựa chọn và có ít nhất một tổ hợp để bán. */
export const hasOptions = (p: Pick<Product, 'options' | 'variants'>): boolean => (p.options?.length ?? 0) > 0 && (p.variants?.length ?? 0) > 0;

/** Tên tổ hợp để hiện cho khách, vd "Tím / 16mm". */
export const variantLabel = (values: string[]): string => values.join(' / ');

/** Lựa chọn ban đầu: nhóm nào chỉ có một giá trị thì chọn sẵn, còn lại để khách chọn. */
export function initialSelection(options: ProductOption[]): Selection {
  return options.map((g) => (g.values.length === 1 ? g.values[0].name : null));
}

/** Tổ hợp khớp lựa chọn khi đã chọn đủ mọi nhóm; chưa đủ hoặc tổ hợp không bán thì null. */
export function findVariant(variants: ProductVariant[], selection: Selection): ProductVariant | null {
  if (selection.some((v) => v === null)) return null;
  return variants.find((v) => v.optionValues.every((x, i) => x === selection[i])) ?? null;
}

/**
 * Giá trị `value` ở nhóm `group` còn chọn được không: có tổ hợp nào chứa nó và khớp các nhóm khác đã chọn.
 * Dùng để làm mờ lựa chọn không có (vd Tím chỉ có 16mm thì chọn Tím xong 14mm bị mờ).
 */
export function isAvailable(variants: ProductVariant[], selection: Selection, group: number, value: string): boolean {
  return variants.some((v) => v.optionValues[group] === value && v.optionValues.every((x, i) => i === group || selection[i] === null || selection[i] === x));
}

/** Đổi lựa chọn ở một nhóm; bấm lại giá trị đang chọn thì bỏ chọn. */
export function toggle(selection: Selection, group: number, value: string): Selection {
  return selection.map((v, i) => (i === group ? (v === value ? null : value) : v));
}

/** Ảnh theo lựa chọn: ảnh của giá trị đã chọn ở nhóm đầu tiên có ảnh; không có thì null (dùng ảnh sản phẩm). */
export function selectionImage(options: ProductOption[], selection: Selection): string | null {
  for (let i = 0; i < options.length; i++) {
    const img = options[i].values.find((v) => v.name === selection[i])?.imageUrl;
    if (img) return img;
  }
  return null;
}

/** Ảnh của mọi giá trị phân loại (theo thứ tự nhóm, giá trị), bỏ rỗng và trùng: gắn thêm vào bộ ảnh sản phẩm. */
export function optionImages(options: ProductOption[]): string[] {
  const all = options.flatMap((g) => g.values.map((v) => (v.imageUrl ?? '').trim())).filter(Boolean);
  return [...new Set(all)];
}

/** Khoảng giá của các tổ hợp (để hiện "1.500.000₫ – 1.689.655₫" khi chưa chọn đủ). */
export function priceRange(variants: ProductVariant[]): { min: number; max: number } | null {
  if (variants.length === 0) return null;
  const prices = variants.map((v) => v.price);
  return { min: Math.min(...prices), max: Math.max(...prices) };
}

/** Thẻ sản phẩm ở danh sách: sản phẩm có phân loại nhiều mức giá thì ghi "Từ" trước giá thấp nhất. */
export function hasPriceRange(p: Pick<Product, 'options' | 'variants'>): boolean {
  const r = hasOptions(p) ? priceRange(p.variants!) : null;
  return !!r && r.min !== r.max;
}

/** Tên các nhóm chưa chọn, để nhắc khách (vd "Chọn Màu sắc, Độ dày"). */
export const missingGroups = (options: ProductOption[], selection: Selection): string[] => options.filter((_, i) => selection[i] === null).map((g) => g.name);

// ───────── Phía admin: sinh bảng tổ hợp từ các nhóm ─────────

export interface VariantDraft { id?: string; optionValues: string[]; price: string; originalPrice: string; sku: string; enabled: boolean }

const fold = (s: string) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi');
const keyOf = (values: string[]) => values.map(fold).join('\u001f');

/** Mọi tổ hợp của các nhóm (tích Descartes), bỏ giá trị trống. Không có nhóm thì rỗng. */
export function combinations(options: ProductOption[]): string[][] {
  const groups = options.map((g) => g.values.map((v) => v.name.trim()).filter(Boolean));
  if (groups.length === 0 || groups.some((g) => g.length === 0)) return [];
  return groups.reduce<string[][]>((acc, values) => acc.flatMap((combo) => values.map((v) => [...combo, v])), [[]]);
}

/** Nhóm đã đủ để sinh tổ hợp: có tên và ít nhất một giá trị có tên. */
export const completeGroups = (options: ProductOption[]): ProductOption[] =>
  options.filter((g) => g.name.trim() && g.values.some((v) => v.name.trim()));

/**
 * Bảng tổ hợp sau khi admin đổi nhóm: giữ giá, SKU, id của tổ hợp cũ trùng giá trị. Tổ hợp mới mà chứa (hoặc nằm trong)
 * một tổ hợp cũ (vd thêm nhóm Độ dày vào Tím) thì kế thừa giá của tổ hợp đó; không có thì lấy giá mặc định.
 * Chỉ dùng nhóm đã đủ (completeGroups), để nhóm đang gõ dở không xóa mất bảng giá.
 */
export function rebuildVariants(options: ProductOption[], previous: VariantDraft[], defaultPrice: string): VariantDraft[] {
  const old = new Map(previous.map((v) => [keyOf(v.optionValues), v]));
  const sets = previous.map((v) => ({ v, set: new Set(v.optionValues.map(fold)) }));
  return combinations(completeGroups(options)).map((values) => {
    const hit = old.get(keyOf(values));
    if (hit) return { ...hit, optionValues: values };
    const mine = new Set(values.map(fold));
    const near = sets.find(({ set }) => set.size > 0 && ([...set].every((x) => mine.has(x)) || [...mine].every((x) => set.has(x))))?.v;
    return { optionValues: values, price: near?.price ?? defaultPrice, originalPrice: near?.originalPrice ?? '', sku: '', enabled: near?.enabled ?? true };
  });
}

/** Đổi tên một giá trị ở nhóm `group`: đổi luôn trong bảng tổ hợp để giữ giá đã nhập. */
export function renameInDrafts(drafts: VariantDraft[], group: number, from: string, to: string): VariantDraft[] {
  return drafts.map((d) => (d.optionValues[group] !== undefined && fold(d.optionValues[group]) === fold(from) ? { ...d, optionValues: d.optionValues.map((x, i) => (i === group ? to : x)) } : d));
}

/** Bảng tổ hợp khi mở form sửa: tổ hợp đang bán lấy từ API, tổ hợp chưa bán để bỏ tick. */
export function draftsFromProduct(options: ProductOption[], variants: ProductVariant[], fmt: (n: number) => string): VariantDraft[] {
  const saved: VariantDraft[] = variants.map((v) => ({ id: v.id, optionValues: v.optionValues, price: fmt(v.price), originalPrice: v.originalPrice ? fmt(v.originalPrice) : '', sku: v.sku ?? '', enabled: true }));
  const byKey = new Map(saved.map((d) => [keyOf(d.optionValues), d]));
  return combinations(completeGroups(options)).map((values) => byKey.get(keyOf(values)) ?? { optionValues: values, price: '', originalPrice: '', sku: '', enabled: false });
}

/** Lỗi nhóm cần sửa trước khi lưu (nhóm có giá trị mà chưa có tên, hoặc có tên mà chưa có giá trị, trùng tên); null nếu ổn. */
export function optionsProblem(options: ProductOption[]): string | null {
  const names = new Set<string>();
  for (const g of options) {
    const name = g.name.trim();
    const values = g.values.map((v) => v.name.trim()).filter(Boolean);
    if (!name && values.length) return 'Có nhóm phân loại chưa đặt tên.';
    if (name && !values.length) return `Nhóm "${name}" cần ít nhất một giá trị.`;
    if (!name) continue;
    if (names.has(fold(name))) return `Nhóm "${name}" bị trùng tên.`;
    names.add(fold(name));
    const seen = new Set<string>();
    for (const v of values) {
      if (seen.has(fold(v))) return `Giá trị "${v}" trong nhóm "${name}" bị trùng.`;
      seen.add(fold(v));
    }
  }
  return null;
}
