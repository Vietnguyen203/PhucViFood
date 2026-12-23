/** Một nhóm sản phẩm trong bảng admin: theo danh mục; không có danh mục thì gom thành "Combo / set quà" hoặc "Chưa có danh mục". */
export interface ProductGroup<P> { key: string; label: string; items: P[] }

interface GroupableProduct { isCombo: boolean; category: { id: string; name: string } | null }

/**
 * Chia các sản phẩm (của trang đang xem) thành nhóm theo danh mục, nhóm xếp theo thứ tự danh mục (sortOrder) như ở cửa hàng;
 * danh mục không có trong danh sách (vd đã tắt) xếp sau theo tên; cuối cùng là combo rồi sản phẩm chưa có danh mục.
 * Trong mỗi nhóm giữ nguyên thứ tự đang sắp xếp.
 */
export function groupByCategory<P extends GroupableProduct>(items: P[], categoryOrder: Array<{ id: string; sortOrder: number }>): ProductGroup<P>[] {
  const groups = new Map<string, ProductGroup<P>>();
  for (const p of items) {
    const key = p.category ? p.category.id : p.isCombo ? '~combo' : '~none';
    const label = p.category ? p.category.name : p.isCombo ? 'Combo / set quà' : 'Chưa có danh mục';
    const g = groups.get(key) ?? { key, label, items: [] };
    g.items.push(p);
    groups.set(key, g);
  }
  const rank = new Map(categoryOrder.map((c) => [c.id, c.sortOrder]));
  const weight = (key: string) => (key === '~combo' ? 2 : key === '~none' ? 3 : rank.has(key) ? 0 : 1);
  return [...groups.values()].sort((a, b) =>
    weight(a.key) - weight(b.key)
    || (rank.get(a.key) ?? 0) - (rank.get(b.key) ?? 0)
    || a.label.localeCompare(b.label, 'vi'));
}
