import { api } from './api';

/** Khối thân bài: đoạn văn, tiêu đề phụ hoặc danh sách. */
export type NewsBlock = { type: 'p'; text: string } | { type: 'h2'; text: string } | { type: 'ul'; items: string[] };

/** Bài viết ở danh sách (không kèm thân bài). */
export interface ArticleCard { slug: string; title: string; category: string; excerpt: string; coverImageUrl: string; publishedAt: string | null }
export interface Article extends ArticleCard { body: string }

/**
 * Thân bài admin gõ là văn bản đơn giản: đoạn cách nhau bằng dòng trống,
 * dòng bắt đầu "## " là tiêu đề phụ, các dòng "- " liên tiếp là một danh sách.
 */
export function parseBody(text: string): NewsBlock[] {
  const blocks: NewsBlock[] = [];
  for (const chunk of text.replace(/\r\n?/g, '\n').split(/\n\s*\n/)) {
    const lines = chunk.split('\n').map((l) => l.trim()).filter(Boolean);
    let para: string[] = [];
    let list: string[] = [];
    const flush = () => {
      if (para.length) blocks.push({ type: 'p', text: para.join(' ') });
      if (list.length) blocks.push({ type: 'ul', items: list });
      para = [];
      list = [];
    };
    for (const line of lines) {
      if (/^##(\s|$)/.test(line)) {
        flush();
        const t = line.slice(2).trim();
        if (t) blocks.push({ type: 'h2', text: t });
      } else if (line.startsWith('- ')) {
        if (para.length) flush();
        const t = line.slice(2).trim();
        if (t) list.push(t);
      } else {
        if (list.length) flush();
        para.push(line);
      }
    }
    flush();
  }
  return blocks;
}

/** dd.mm.yyyy theo giờ Việt Nam; thiếu ngày thì để trống. */
export function formatArticleDate(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  return `${g('day')}.${g('month')}.${g('year')}`;
}

export async function fetchArticles(signal?: AbortSignal, limit?: number): Promise<ArticleCard[]> {
  return (await api<ArticleCard[]>(`/public/articles${limit ? `?limit=${limit}` : ''}`, { signal })).data;
}

export async function fetchArticle(slug: string, signal?: AbortSignal): Promise<Article> {
  return (await api<Article>(`/public/articles/${encodeURIComponent(slug)}`, { signal })).data;
}
