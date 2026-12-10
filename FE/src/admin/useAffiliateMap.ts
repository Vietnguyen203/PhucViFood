import { useAsync } from "../lib/useAsync";
import type { AdminAffiliate } from "../lib/admin/types";
import { useAdmin } from "./AdminContext";

/** Số trang tối đa đọc khi tra tên CTV (100 CTV mỗi trang). */
const MAX_PAGES = 10;

/**
 * Bảng tra CTV/team theo id (tên, mã giới thiệu, link kênh chính) để hiện nguồn của đơn. Đơn và lượt bấm chỉ lưu id CTV
 * (mỗi service một database), nên tên lấy từ danh sách CTV. `enabled` false thì không gọi (vd tài khoản CSKH không có quyền).
 */
export function useAffiliateMap(enabled = true) {
  const { adm } = useAdmin();
  return useAsync(async (signal) => {
    const map = new Map<string, AdminAffiliate>();
    if (!enabled) return map;
    for (let page = 1; page <= MAX_PAGES; page++) {
      const res = await adm<AdminAffiliate[]>(`/affiliates?page=${page}&pageSize=100&sort=createdAt`, { signal });
      for (const a of res.data) map.set(a.id, a);
      if (page >= (res.meta?.pagination?.totalPages ?? 1)) break;
    }
    return map;
  }, [enabled]);
}
