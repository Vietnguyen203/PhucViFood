/**
 * Cột danh sách chữ lưu dạng JSON (MariaDB không có kiểu mảng như Postgres): đọc ra luôn là string[];
 * dữ liệu hỏng (không phải mảng, phần tử không phải chữ) thì bỏ qua thay vì làm lỗi API.
 */
export function stringList(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}
