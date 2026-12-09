/** Chọn nhiều dòng trong bảng quản trị và chạy thao tác hàng loạt (thuần, không phụ thuộc React). */

export type CheckState = 'none' | 'some' | 'all';

/** Trạng thái ô "chọn tất cả" của một nhóm id: chưa chọn, chọn một phần, chọn hết. */
export function checkState(ids: string[], selected: ReadonlySet<string>): CheckState {
  const n = ids.filter((id) => selected.has(id)).length;
  return n === 0 ? 'none' : n === ids.length ? 'all' : 'some';
}

/** Bật/tắt một id. */
export function toggleOne(selected: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id); else next.add(id);
  return next;
}

/** Bấm ô chọn của cả nhóm: đã chọn hết thì bỏ chọn cả nhóm, còn lại thì chọn hết nhóm. */
export function toggleGroup(selected: ReadonlySet<string>, ids: string[]): Set<string> {
  const next = new Set(selected);
  if (checkState(ids, selected) === 'all') ids.forEach((id) => next.delete(id));
  else ids.forEach((id) => next.add(id));
  return next;
}

/** Chỉ giữ các id còn trên trang (vd sau khi tải lại). Không đổi thì trả lại chính tập cũ. */
export function pruneSelection(selected: ReadonlySet<string>, visibleIds: string[]): ReadonlySet<string> {
  const keep = [...selected].filter((id) => visibleIds.includes(id));
  return keep.length === selected.size ? selected : new Set(keep);
}

export interface BulkResult<T> { item: T; ok: boolean; error?: string }

/** Chạy lần lượt từng mục (không song song, tránh dồn tải lên server); lỗi của mục nào ghi vào mục đó, không dừng cả loạt. */
export async function runEach<T>(items: T[], fn: (item: T) => Promise<unknown>, describe: (e: unknown) => string): Promise<BulkResult<T>[]> {
  const out: BulkResult<T>[] = [];
  for (const item of items) {
    try { await fn(item); out.push({ item, ok: true }); } catch (e) { out.push({ item, ok: false, error: describe(e) }); }
  }
  return out;
}
