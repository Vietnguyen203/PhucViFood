import { headingText } from './productDescription';

/**
 * Mô tả chi tiết dạng khối trong form admin: mỗi khối có tiêu đề (khách thấy in đậm, in hoa) và nội dung.
 * Vẫn lưu thành một đoạn chữ như cũ ("## Tiêu đề" rồi nội dung, các khối cách nhau dòng trống), nên trang khách,
 * SEO và mô tả cũ không phải đổi; mở form thì mô tả cũ tự tách thành khối.
 */
export interface DescSection { title: string; body: string }

/** Giới hạn khớp ô mô tả của backend. */
export const DESCRIPTION_MAX = 5000;
export const SECTION_TITLE_MAX = 100;

/** Tách mô tả thành khối: dòng tiêu đề ("## ..." hoặc VIẾT HOA) mở khối mới; chữ trước tiêu đề đầu tiên là khối không tiêu đề. */
export function parseSections(raw: string | null | undefined): DescSection[] {
  const out: DescSection[] = [];
  let cur: DescSection | null = null;
  const lines: string[] = [];
  const close = () => {
    const body = lines.join('\n').replace(/^\n+|\s+$/g, '');
    if (cur) out.push({ title: cur.title, body });
    else if (body) out.push({ title: '', body });
    lines.length = 0;
  };
  for (const line of (raw ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const h = headingText(line);
    if (h !== null) { close(); cur = { title: h, body: '' }; continue; }
    lines.push(line);
  }
  close();
  return out;
}

/** Ghép khối lại thành chữ để lưu; bỏ khối trống hẳn. Tiêu đề viết "## " để giữ đúng chữ admin gõ (không bắt viết hoa). */
export function serializeSections(sections: readonly DescSection[]): string {
  return sections
    .map((s) => ({ title: s.title.replace(/\s+/g, ' ').trim(), body: s.body.replace(/\r\n?/g, '\n').replace(/^\n+|\s+$/g, '') }))
    .filter((s) => s.title || s.body)
    .map((s) => (s.title ? `## ${s.title}${s.body ? `\n${s.body}` : ''}` : s.body))
    .join('\n\n');
}
