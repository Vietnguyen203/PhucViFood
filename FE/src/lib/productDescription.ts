/**
 * Chia mô tả sản phẩm (chữ thường admin nhập) thành khối để hiển thị dễ đọc:
 * - Dòng viết HOA toàn bộ, ngắn (vd "THÀNH PHẦN", "HƯỚNG DẪN SỬ DỤNG") là tiêu đề nhỏ.
 * - Các dòng liền nhau là một đoạn (giữ xuống dòng); dòng trống tách đoạn.
 * - Dòng dạng "Nhãn: nội dung" (nhãn ngắn) tách nhãn để in đậm.
 * Không thêm, bớt hay sửa chữ của admin.
 */

export interface DescLine { label: string | null; text: string }
export type DescBlock = { kind: 'heading'; text: string } | { kind: 'para'; lines: DescLine[] };

const MAX_HEADING = 60;
const MAX_LABEL = 30;

/** Dòng là tiêu đề: có ít nhất 3 chữ cái, mọi chữ cái đều viết hoa, ngắn, không kết thúc bằng dấu câu của câu văn. */
export function isHeadingLine(line: string): boolean {
  const t = line.trim();
  if (!t || t.length > MAX_HEADING || /[.,;]$/.test(t)) return false;
  const letters = t.replace(/[^\p{L}]/gu, '');
  return letters.length >= 3 && letters === letters.toLocaleUpperCase('vi') && letters !== letters.toLocaleLowerCase('vi');
}

/** "Hương vị: Cay thơm" → nhãn "Hương vị", nội dung "Cay thơm". Nhãn dài hoặc có chữ số (giờ, giá) thì giữ nguyên dòng. */
export function splitLabel(line: string): DescLine {
  const i = line.indexOf(':');
  if (i > 0 && i <= MAX_LABEL) {
    const label = line.slice(0, i).trim();
    const text = line.slice(i + 1).trim();
    if (label && text && !/\d/.test(label)) return { label, text };
  }
  return { label: null, text: line.trim() };
}

export function descriptionBlocks(raw: string): DescBlock[] {
  const blocks: DescBlock[] = [];
  let para: DescLine[] = [];
  const flush = () => { if (para.length) { blocks.push({ kind: 'para', lines: para }); para = []; } };
  for (const line of raw.replace(/\r\n?/g, '\n').split('\n')) {
    if (!line.trim()) { flush(); continue; }
    if (isHeadingLine(line)) { flush(); blocks.push({ kind: 'heading', text: line.trim() }); continue; }
    para.push(splitLabel(line));
  }
  flush();
  return blocks;
}
