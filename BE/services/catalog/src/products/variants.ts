import { AppException } from '@phucvi/shared-library/api';

/** Giới hạn để form admin và trang sản phẩm vẫn dùng được (tổ hợp tăng theo cấp số nhân). */
export const MAX_OPTION_GROUPS = 5;
export const MAX_OPTION_VALUES = 30;
export const MAX_VARIANTS = 200;

export interface OptionValue { name: string; imageUrl: string | null }
export interface OptionGroup { name: string; values: OptionValue[] }
/** Dữ liệu admin gửi lên (ảnh có thể bỏ trống). */
export interface OptionGroupInput { name: string; values: Array<{ name: string; imageUrl?: string | null }> }
export interface VariantInput { id?: string; optionValues: string[]; price: number; originalPrice?: number | null; sku?: string | null }
export interface NormalizedVariant { id?: string; optionValues: string[]; price: bigint; originalPrice: bigint | null; sku: string | null; sortOrder: number }

const fail = (field: 'options' | 'variants', message: string) => AppException.validation([{ field, messages: [message] }]);
/** So tên không phân biệt hoa thường và khoảng trắng thừa (tránh "Tím" và "tím " thành hai lựa chọn). */
const fold = (s: string) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi');
/** Khóa của một tổ hợp để so trùng. */
export const comboKey = (values: string[]) => values.map(fold).join('\u001f');

/** Đọc cột options (JSON) thành mảng nhóm; dữ liệu sai dạng thì coi như không có lựa chọn. */
export function readOptions(raw: unknown): OptionGroup[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((g) => {
    if (!g || typeof g !== 'object' || typeof (g as OptionGroup).name !== 'string' || !Array.isArray((g as OptionGroup).values)) return [];
    const values = (g as OptionGroup).values
      .filter((v) => v && typeof v.name === 'string')
      .map((v) => ({ name: v.name, imageUrl: typeof v.imageUrl === 'string' && v.imageUrl ? v.imageUrl : null }));
    return [{ name: (g as OptionGroup).name, values }];
  });
}

/**
 * Kiểm tra và chuẩn hóa nhóm lựa chọn + tổ hợp admin gửi lên:
 * - không có nhóm thì không có tổ hợp; có nhóm thì cần ít nhất một tổ hợp, và sản phẩm không phải combo;
 * - tên nhóm, tên giá trị không trùng (không phân biệt hoa thường); mỗi tổ hợp chọn đúng một giá trị có thật ở mỗi nhóm;
 * - không trùng tổ hợp, không trùng SKU; giá gốc (nếu có) từ giá bán trở lên.
 * Giá trị trong tổ hợp được viết lại đúng như tên giá trị của nhóm.
 */
export function normalizeVariants(options: OptionGroupInput[], variants: VariantInput[], isCombo: boolean): { options: OptionGroup[]; variants: NormalizedVariant[] } {
  if (options.length === 0) {
    if (variants.length) throw fail('variants', 'sản phẩm không có nhóm lựa chọn thì không có tổ hợp');
    return { options: [], variants: [] };
  }
  if (isCombo) throw fail('options', 'combo không dùng nhóm lựa chọn');
  if (options.length > MAX_OPTION_GROUPS) throw fail('options', `tối đa ${MAX_OPTION_GROUPS} nhóm lựa chọn`);
  const groupNames = new Set<string>();
  const lookup: Array<Map<string, string>> = [];
  const cleanOptions = options.map((g) => {
    const name = g.name.trim().replace(/\s+/g, ' ');
    if (!name) throw fail('options', 'tên nhóm lựa chọn không được trống');
    if (groupNames.has(fold(name))) throw fail('options', `nhóm "${name}" bị trùng`);
    groupNames.add(fold(name));
    if (g.values.length === 0) throw fail('options', `nhóm "${name}" cần ít nhất một giá trị`);
    if (g.values.length > MAX_OPTION_VALUES) throw fail('options', `nhóm "${name}" tối đa ${MAX_OPTION_VALUES} giá trị`);
    const byKey = new Map<string, string>();
    const values = g.values.map((v) => {
      const vName = v.name.trim().replace(/\s+/g, ' ');
      if (!vName) throw fail('options', `giá trị trong nhóm "${name}" không được trống`);
      if (byKey.has(fold(vName))) throw fail('options', `giá trị "${vName}" trong nhóm "${name}" bị trùng`);
      byKey.set(fold(vName), vName);
      return { name: vName, imageUrl: v.imageUrl ?? null };
    });
    lookup.push(byKey);
    return { name, values };
  });

  if (variants.length === 0) throw fail('variants', 'cần ít nhất một tổ hợp có giá');
  if (variants.length > MAX_VARIANTS) throw fail('variants', `tối đa ${MAX_VARIANTS} tổ hợp`);
  const seen = new Set<string>();
  const skus = new Set<string>();
  const clean = variants.map((v, i) => {
    if (v.optionValues.length !== cleanOptions.length) throw fail('variants', `tổ hợp thứ ${i + 1} phải chọn đủ ${cleanOptions.length} nhóm`);
    const values = v.optionValues.map((raw, gi) => {
      const found = lookup[gi].get(fold(raw));
      if (!found) throw fail('variants', `"${raw}" không có trong nhóm "${cleanOptions[gi].name}"`);
      return found;
    });
    const key = comboKey(values);
    if (seen.has(key)) throw fail('variants', `tổ hợp "${values.join(' / ')}" bị trùng`);
    seen.add(key);
    if (v.originalPrice !== null && v.originalPrice !== undefined && v.originalPrice < v.price) {
      throw fail('variants', `giá gốc của "${values.join(' / ')}" phải từ giá bán trở lên`);
    }
    const sku = v.sku?.trim() || null;
    if (sku) {
      if (skus.has(sku.toLowerCase())) throw fail('variants', `SKU "${sku}" bị trùng`);
      skus.add(sku.toLowerCase());
    }
    return { id: v.id, optionValues: values, price: BigInt(v.price), originalPrice: v.originalPrice == null ? null : BigInt(v.originalPrice), sku, sortOrder: i };
  });
  return { options: cleanOptions, variants: clean };
}

/** Giá hiển thị của sản phẩm có lựa chọn: tổ hợp rẻ nhất (kèm giá gốc của chính tổ hợp đó). */
export function cheapest(variants: Array<{ price: bigint; originalPrice: bigint | null }>): { price: bigint; originalPrice: bigint | null } | null {
  if (variants.length === 0) return null;
  const min = variants.reduce((a, b) => (b.price < a.price ? b : a));
  return { price: min.price, originalPrice: min.originalPrice };
}

/** Tên hiển thị của một tổ hợp, vd "Tím / 16mm". */
export const variantLabel = (optionValues: string[]) => optionValues.join(' / ');
