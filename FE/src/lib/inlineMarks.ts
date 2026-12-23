/**
 * Kiểu chữ trong dòng admin gõ (dùng chung cho trang thông tin, bài viết, landing, câu chuyện thương hiệu, mô tả sản phẩm):
 * - **chữ** in đậm
 * - *chữ* in nghiêng
 * - __chữ__ gạch chân
 * Ký hiệu phải bám sát chữ (không có dấu cách ngay trong) và không dính liền chữ/số bên ngoài, để "5*3*2" hay "a__b__c"
 * vẫn là chữ thường. Không lồng nhau; ký hiệu lẻ, không có cặp thì giữ nguyên như chữ. Chỉ tách chuỗi, không bao giờ chèn HTML.
 */

export type Mark = 'bold' | 'italic' | 'underline';
export interface MarkedText { text: string; mark: Mark | null }

const MARKS = /(?<![\p{L}\p{N}*])\*\*(?!\s)(.+?)(?<!\s)\*\*(?![\p{L}\p{N}*])|(?<![\p{L}\p{N}_])__(?!\s)(.+?)(?<!\s)__(?![\p{L}\p{N}_])|(?<![\p{L}\p{N}*])\*(?![\s*])([^*]+?)(?<!\s)\*(?![\p{L}\p{N}*])/gu;

/** Tách một đoạn chữ thành phần thường và phần đậm / nghiêng / gạch chân. */
export function splitMarks(text: string): MarkedText[] {
  const out: MarkedText[] = [];
  let last = 0;
  for (const m of text.matchAll(MARKS)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), mark: null });
    if (m[1] !== undefined) out.push({ text: m[1], mark: 'bold' });
    else if (m[2] !== undefined) out.push({ text: m[2], mark: 'underline' });
    else out.push({ text: m[3], mark: 'italic' });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), mark: null });
  return out;
}

export type TextSize = 'small' | 'large' | 'xlarge';
/** Chữ trong thẻ cỡ chữ admin gõ (nút "Cỡ chữ" trong admin chèn đúng các thẻ này). */
export const SIZE_TAGS: Record<TextSize, string> = { small: 'nhỏ', large: 'to', xlarge: 'rất to' };
const SIZE_BY_TAG = new Map(Object.entries(SIZE_TAGS).map(([k, v]) => [v, k as TextSize]));
const SIZES = /\[(nhỏ|to|rất to)\](.+?)\[\/\1\]/gu;

/** Tách một dòng thành các phần theo cỡ chữ (null: cỡ thường); thẻ lẻ, không có cặp thì giữ nguyên như chữ. */
export function splitSizes(text: string): Array<{ text: string; size: TextSize | null }> {
  const out: Array<{ text: string; size: TextSize | null }> = [];
  let last = 0;
  for (const m of text.matchAll(SIZES)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), size: null });
    out.push({ text: m[2], size: SIZE_BY_TAG.get(m[1]) ?? null });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), size: null });
  return out;
}

/** Bỏ ký hiệu cỡ chữ, đậm / nghiêng / gạch chân, giữ chữ (cho chữ trơn: tóm tắt, thẻ SEO, nhận diện tiêu đề). */
export function stripMarks(text: string): string {
  return splitMarks(text.replace(SIZES, '$2')).map((p) => p.text).join('');
}

/**
 * Bọc đoạn đang chọn [start, end) trong thẻ cỡ chữ (nút "Cỡ chữ" của admin). Chưa chọn gì thì chèn cặp thẻ rỗng ở con trỏ.
 * Trả nội dung mới và vùng chọn mới (vẫn là chữ vừa bọc, hoặc con trỏ nằm giữa cặp thẻ).
 */
export function wrapSize(text: string, start: number, end: number, size: TextSize): { text: string; start: number; end: number } {
  const open = `[${SIZE_TAGS[size]}]`;
  const inner = text.slice(start, end);
  const next = text.slice(0, start) + open + inner + `[/${SIZE_TAGS[size]}]` + text.slice(end);
  return { text: next, start: start + open.length, end: start + open.length + inner.length };
}
