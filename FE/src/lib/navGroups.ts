/** Logic thuần cho menu thanh bên theo nhóm thả xuống (khung AppShell). */

export interface NavGroupLike { group: string; items: ReadonlyArray<readonly [to: string, label: string]> }

/** Mục khớp với đường dẫn: mục gốc (rootPath) chỉ khớp đúng; mục khác khớp cả trang con. */
function matches(to: string, pathname: string, rootPath: string): boolean {
  if (pathname === to) return true;
  return to !== rootPath && pathname.startsWith(to + "/");
}

/** Tên nhóm chứa trang đang mở (lấy mục khớp dài nhất), null nếu không nhóm nào khớp. */
export function activeGroupName(nav: ReadonlyArray<NavGroupLike>, pathname: string, rootPath: string): string | null {
  let best: { group: string; len: number } | null = null;
  for (const g of nav) {
    for (const [to] of g.items) {
      if (matches(to, pathname, rootPath) && (!best || to.length > best.len)) best = { group: g.group, len: to.length };
    }
  }
  return best ? best.group : null;
}

/** Đọc danh sách nhóm đang mở đã lưu; dữ liệu hỏng hoặc chưa có thì trả về null. */
export function parseOpenGroups(raw: string | null): string[] | null {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : null;
  } catch {
    return null;
  }
}

/** Đảo trạng thái mở/đóng của một nhóm. */
export function toggleGroup(open: ReadonlyArray<string>, group: string): string[] {
  return open.includes(group) ? open.filter((g) => g !== group) : [...open, group];
}

/** Bảo đảm nhóm (nếu có) đang mở; giữ nguyên mảng khi đã mở sẵn. */
export function ensureOpen(open: string[], group: string | null): string[] {
  return group && !open.includes(group) ? [...open, group] : open;
}
