// Xuất bảng quản trị ra Excel (.xlsx) ngay trên trình duyệt: lấy hết các trang theo bộ lọc đang chọn rồi dựng file.
// Thư viện exceljs chỉ tải khi bấm xuất (import động) để trang quản trị không nặng thêm.

export type ColumnKind = 'text' | 'money' | 'int' | 'datetime' | 'percent';

export interface XlsxColumn<T> {
  header: string;
  width?: number;
  kind?: ColumnKind;
  value: (row: T) => unknown;
}

/**
 * Ô chữ bắt đầu bằng = + - @ (hoặc tab, xuống dòng) có thể bị Excel hiểu là công thức khi người dùng sửa ô
 * (tiêm công thức qua dữ liệu khách nhập). Thêm dấu nháy đơn phía trước để luôn là chữ. Giống safeCell ở service customer.
 */
export function safeCell(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

/** Giờ Việt Nam dạng "2026-11-25 14:30" (UTC+7 quanh năm); thiếu hoặc sai thì rỗng. */
export function fmtVnDateTime(iso: unknown): string {
  if (typeof iso !== 'string' && !(iso instanceof Date)) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Date(d.getTime() + 7 * 3_600_000).toISOString().replace('T', ' ').slice(0, 16);
}

/** Giá trị ô theo kiểu cột: số giữ là số (để Excel cộng được), ngày đổi sang giờ Việt Nam, chữ được làm an toàn. */
export function toCellValue(kind: ColumnKind, v: unknown): string | number {
  if (v === null || v === undefined || v === '') return '';
  if (kind === 'money' || kind === 'int' || kind === 'percent') {
    const n = typeof v === 'number' ? v : Number(v);
    return Number.isFinite(n) ? n : '';
  }
  if (kind === 'datetime') return fmtVnDateTime(v);
  return safeCell(String(v));
}

/** Tên file "don-hang-202612011430.xlsx" theo giờ Việt Nam. */
export function exportFileName(prefix: string, now: Date = new Date()): string {
  return `${prefix}-${fmtVnDateTime(now.toISOString()).replace(/[-: ]/g, '')}.xlsx`;
}

/** Số dòng tối đa mỗi lần xuất: đủ cho bản demo, tránh treo trình duyệt. */
export const MAX_EXPORT_ROWS = 10_000;

export interface PageFetch<T> { items: T[]; totalPages: number }

/** Lấy lần lượt mọi trang (100 dòng mỗi trang, mức tối đa của API) cho tới khi hết hoặc chạm giới hạn. */
export async function fetchAllPages<T>(fetchPage: (page: number, pageSize: number) => Promise<PageFetch<T>>, max = MAX_EXPORT_ROWS): Promise<{ rows: T[]; truncated: boolean }> {
  const pageSize = 100;
  const rows: T[] = [];
  for (let page = 1; ; page++) {
    const { items, totalPages } = await fetchPage(page, pageSize);
    rows.push(...items);
    if (rows.length >= max) return { rows: rows.slice(0, max), truncated: rows.length > max || page < totalPages };
    if (page >= totalPages || items.length === 0) return { rows, truncated: false };
  }
}

const NUM_FMT: Partial<Record<ColumnKind, string>> = { money: '#,##0', int: '0', percent: '0.##' };

/** Dựng file .xlsx: dòng tiêu đề in đậm, cố định khi cuộn, có bộ lọc; cột tiền định dạng có dấu phân cách hàng nghìn. */
export async function buildXlsx<T>(sheetName: string, columns: XlsxColumn<T>[], rows: T[]): Promise<Blob> {
  const mod = await import('exceljs');
  const ExcelJS = (mod as unknown as { default?: typeof mod }).default ?? mod;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Phúc Vị Foods';
  const ws = wb.addWorksheet(sheetName.slice(0, 31)); // Excel giới hạn tên trang 31 ký tự
  ws.columns = columns.map((c, i) => ({ header: c.header, key: `c${i}`, width: c.width ?? 18, style: NUM_FMT[c.kind ?? 'text'] ? { numFmt: NUM_FMT[c.kind ?? 'text'] } : {} }));
  for (const r of rows) ws.addRow(columns.map((c) => toCellValue(c.kind ?? 'text', c.value(r))));
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  if (rows.length > 0) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

/** Lưu Blob thành file tải về. */
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = fileName;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
