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

/** Bỏ ký hiệu đậm / nghiêng / gạch chân, giữ chữ (cho chữ trơn: tóm tắt, thẻ SEO, nhận diện tiêu đề). */
export function stripMarks(text: string): string {
  return splitMarks(text).map((p) => p.text).join('');
}
