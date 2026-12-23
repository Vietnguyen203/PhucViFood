import { splitMarks, splitSizes, stripMarks, type TextSize } from './inlineMarks';

/**
 * Chia mô tả sản phẩm (chữ thường admin nhập) thành khối để hiển thị dễ đọc:
 * - Dòng viết HOA toàn bộ, ngắn (vd "THÀNH PHẦN", "HƯỚNG DẪN SỬ DỤNG") là tiêu đề nhỏ.
 * - Các dòng liền nhau là một đoạn (giữ xuống dòng); dòng trống tách đoạn.
 * - Dòng dạng "Nhãn: nội dung" (nhãn ngắn) tách nhãn để in đậm.
 * Admin đánh dấu thêm (nút trong form sản phẩm chèn sẵn):
 * - "## Tiêu đề" là tiêu đề nhỏ (không cần viết hoa).
 * - "**chữ**" in đậm, "*chữ*" in nghiêng, "__chữ__" gạch chân ở bất kỳ đâu trong dòng.
 * - Dòng bắt đầu "- " hoặc "• " là gạch đầu dòng (các dòng liền nhau thành một danh sách).
 * Chỉ tách thành chữ thường và chữ đậm để React hiển thị, không bao giờ chèn HTML.
 * Không thêm, bớt hay sửa chữ của admin (trừ các ký hiệu đánh dấu).
 */

export interface DescLine { label: string | null; text: string }
export type DescBlock = { kind: 'heading'; text: string } | { kind: 'para'; lines: DescLine[] } | { kind: 'list'; items: DescLine[] };
/** Một đoạn chữ trong dòng: thường, in đậm, in nghiêng hoặc gạch chân. */
export interface InlinePart { text: string; bold: boolean; italic?: true; underline?: true; size?: TextSize }

const HEADING_MARK = /^\s*#{1,3}\s+(\S.*)$/;
const BULLET_MARK = /^\s*[-•]\s+(\S.*)$/;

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
  let list: DescLine[] = [];
  const flush = () => {
    if (para.length) { blocks.push({ kind: 'para', lines: para }); para = []; }
    if (list.length) { blocks.push({ kind: 'list', items: list }); list = []; }
  };
  for (const line of raw.replace(/\r\n?/g, '\n').split('\n')) {
    if (!line.trim()) { flush(); continue; }
    const marked = HEADING_MARK.exec(line);
    if (marked) { flush(); blocks.push({ kind: 'heading', text: stripBold(marked[1].trim()) }); continue; }
    if (isHeadingLine(stripBold(line))) { flush(); blocks.push({ kind: 'heading', text: stripBold(line.trim()) }); continue; }
    const bullet = BULLET_MARK.exec(line);
    if (bullet) {
      if (para.length) { blocks.push({ kind: 'para', lines: para }); para = []; }
      list.push(splitLabel(bullet[1]));
      continue;
    }
    if (list.length) { blocks.push({ kind: 'list', items: list }); list = []; }
    para.push(splitLabel(line));
  }
  flush();
  return blocks;
}

/** Dòng là tiêu đề khối ("## ..." hoặc dòng VIẾT HOA ngắn): trả chữ tiêu đề, không phải thì null. */
export function headingText(line: string): string | null {
  const marked = HEADING_MARK.exec(line);
  if (marked) return stripBold(marked[1].trim());
  return isHeadingLine(stripBold(line)) ? stripBold(line.trim()) : null;
}

/** Bỏ ký hiệu đậm, nghiêng, gạch chân (giữ chữ bên trong). */
export function stripBold(text: string): string {
  return stripMarks(text);
}

/** Tách một dòng thành phần thường và phần đậm / nghiêng / gạch chân, kèm cỡ chữ (xem lib/inlineMarks); ký hiệu lẻ giữ nguyên như chữ. */
export function inlineParts(text: string): InlinePart[] {
  return splitSizes(text).flatMap(({ text: t, size }) => splitMarks(t).map((p) => ({
    text: p.text, bold: p.mark === 'bold',
    ...(p.mark === 'italic' ? { italic: true as const } : {}),
    ...(p.mark === 'underline' ? { underline: true as const } : {}),
    ...(size ? { size } : {}),
  })));
}

/** Mô tả dạng chữ trơn (bỏ ký hiệu ##, **, gạch đầu dòng) cho thẻ meta SEO và đoạn tóm tắt ở trang chủ. */
export function plainDescription(raw: string | null | undefined): string {
  return (raw ?? '')
    .split(/\r?\n/)
    .map((l) => stripBold(l.replace(HEADING_MARK, '$1').replace(BULLET_MARK, '$1')))
    .join('\n');
}
