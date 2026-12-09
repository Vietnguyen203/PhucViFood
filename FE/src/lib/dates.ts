// Ngày hiển thị cho người dùng luôn theo kiểu Việt Nam dd/mm/yyyy; bên trong (state, API) vẫn là YYYY-MM-DD.

/** YYYY-MM-DD → dd/mm/yyyy; chuỗi rỗng hoặc sai dạng thì trả chuỗi rỗng. */
export function isoToVnDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

/** dd/mm/yyyy (cho phép d/m/yyyy) → YYYY-MM-DD; ngày không có thật (31/02, 00/01...) thì null. */
export function vnDateToIso(text: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim());
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (y < 1900 || date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return `${m[3]}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Gõ số tới đâu tự chèn dấu "/" tới đó: "0912" → "09/12", "09122026" → "09/12/2026". Giữ nguyên nếu người dùng tự gõ "/". */
export function maskVnDate(input: string): string {
  if (input.includes('/')) return input.replace(/[^\d/]/g, '').slice(0, 10);
  const digits = input.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/** Cộng/trừ số ngày cho ngày dạng YYYY-MM-DD. */
export function addDays(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}
