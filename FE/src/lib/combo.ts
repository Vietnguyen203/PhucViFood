/** Combo / set quà: một sản phẩm có giá và tồn kho riêng, kèm danh sách món bên trong (chỉ để hiển thị). */

/** Một món trong combo như API trả về. Khách: món đã ẩn hoặc xóa có slug null (không dẫn link). */
export interface ComboItem { productId: string; name: string; slug: string | null; imageUrl: string | null; unit: string | null; quantity: number }

/** Dòng đang soạn trong form admin (số lượng còn là chữ người dùng gõ). */
export interface ComboDraftLine { productId: string; quantity: string }

/** Tóm tắt món trong set: "2 × Miến gà, 1 × Bò xuyên tiêu". */
export function comboSummary(items: Pick<ComboItem, 'name' | 'quantity'>[]): string {
  return items.map((i) => `${i.quantity} × ${i.name}`).join(', ');
}

/** Tổng giá bán lẻ các món (để admin đặt giá combo cho hợp lý). Thiếu giá món nào thì null. */
export function comboRetailTotal(lines: ComboDraftLine[], priceOf: (productId: string) => number | undefined): number | null {
  let total = 0;
  for (const l of lines) {
    const price = priceOf(l.productId);
    const qty = Number(l.quantity);
    if (price === undefined || !Number.isInteger(qty) || qty < 1) return null;
    total += price * qty;
  }
  return lines.length ? total : null;
}

/** Kiểm tra trước khi gửi; trả lỗi tiếng Việt hoặc null. Backend vẫn kiểm tra lại. */
export function comboDraftProblem(lines: ComboDraftLine[]): string | null {
  const filled = lines.filter((l) => l.productId);
  if (!filled.length) return 'Combo cần ít nhất 1 món.';
  if (new Set(filled.map((l) => l.productId)).size !== filled.length) return 'Mỗi sản phẩm chỉ chọn một lần, tăng số lượng nếu cần nhiều.';
  if (filled.some((l) => { const q = Number(l.quantity); return !Number.isInteger(q) || q < 1 || q > 99; })) return 'Số lượng mỗi món từ 1 đến 99.';
  return null;
}

/** Số món tối đa trong một combo (khớp giới hạn của backend). */
export const COMBO_MAX_ITEMS = 20;

/** Tick / bỏ tick một sản phẩm trong phiếu chọn món: tick thì thêm cuối danh sách với số lượng 1, bỏ tick thì gỡ ra. */
export function toggleComboLine(lines: ComboDraftLine[], productId: string, checked: boolean): ComboDraftLine[] {
  const has = lines.some((l) => l.productId === productId);
  if (checked) return has || lines.length >= COMBO_MAX_ITEMS ? lines : [...lines, { productId, quantity: '1' }];
  return lines.filter((l) => l.productId !== productId);
}
