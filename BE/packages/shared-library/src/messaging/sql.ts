/** Phần của Prisma client (hoặc transaction client) mà outbox/inbox cần: chạy SQL thô. */
export interface RawExecutor {
  $executeRawUnsafe(query: string, ...values: unknown[]): Promise<number>;
  $queryRawUnsafe<T = unknown>(query: string, ...values: unknown[]): Promise<T>;
}

/** Client có thể mở transaction tương tác (PrismaClient). */
export interface TransactionalClient extends RawExecutor {
  $transaction<R>(fn: (tx: RawExecutor) => Promise<R>, options?: { maxWait?: number; timeout?: number }): Promise<R>;
}

export interface TableRef {
  /**
   * Tên miền (vd "ordering"), dùng làm khóa để chọn outbox/inbox. MariaDB: mỗi service một database nên tên miền
   * không có trong SQL; database lấy từ địa chỉ kết nối.
   */
  schema: string;
  /** Tên bảng; mặc định theo bảng outbox/inbox chuẩn. Affiliate: outbox của miền commission là commission_outbox_events. */
  table?: string;
}

const IDENT_RE = /^[a-z_][a-z0-9_]{0,63}$/;

/** Tên bảng không đi qua tham số được, nên chỉ nhận định danh an toàn rồi mới ghép vào SQL (dấu ` của MariaDB). */
export function quoteIdent(name: string): string {
  if (!IDENT_RE.test(name)) throw new Error(`Định danh SQL không hợp lệ: "${name}"`);
  return `\`${name}\``;
}

/** Bảng outbox/inbox của một miền trong database của service (tên miền vẫn được kiểm tra để bắt cấu hình sai). */
export function qualifiedTable(ref: TableRef, defaultTable: string): string {
  quoteIdent(ref.schema);
  return quoteIdent(ref.table ?? defaultTable);
}
