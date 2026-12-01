import { useState } from "react";
import { describeError, type PageMeta } from "../lib/api";
import { buildQuery, type ListQuery } from "../lib/admin/query";
import { buildXlsx, exportFileName, fetchAllPages, MAX_EXPORT_ROWS, saveBlob, type XlsxColumn } from "../lib/admin/xlsx";
import { useAdmin } from "./AdminContext";

/** Nút xuất Excel theo đúng bộ lọc và sắp xếp đang xem (mọi trang, tối đa MAX_EXPORT_ROWS dòng). */
export function ExportButton<T>({ path, query, sheet, filePrefix, columns, label = "Xuất Excel" }: {
  path: string; query: ListQuery; sheet: string; filePrefix: string; columns: XlsxColumn<T>[]; label?: string;
}) {
  const { adm, notify } = useAdmin();
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    try {
      const { rows, truncated } = await fetchAllPages<T>(async (page, pageSize) => {
        const r = await adm<T[]>(`${path}${buildQuery({ ...query, page, pageSize })}`);
        return { items: r.data, totalPages: (r.meta?.pagination as PageMeta | undefined)?.totalPages ?? 1 };
      });
      if (rows.length === 0) { notify("Không có dòng nào để xuất", "error"); return; }
      saveBlob(await buildXlsx(sheet, columns, rows), exportFileName(filePrefix));
      notify(truncated ? `Đã xuất ${rows.length.toLocaleString("vi-VN")} dòng đầu (giới hạn ${MAX_EXPORT_ROWS.toLocaleString("vi-VN")}); thu hẹp bộ lọc để xuất phần còn lại` : `Đã xuất ${rows.length.toLocaleString("vi-VN")} dòng`);
    } catch (e) {
      notify(describeError(e, "Không xuất được file, vui lòng thử lại."), "error");
    } finally {
      setBusy(false);
    }
  }

  return <button type="button" className="ad-btn" disabled={busy} onClick={() => void run()}>{busy ? "Đang xuất..." : label}</button>;
}
