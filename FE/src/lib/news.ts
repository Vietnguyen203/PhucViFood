import { api } from './api';

/** Bài viết ở danh sách (không kèm thân bài). */
export interface ArticleCard { slug: string; title: string; category: string; excerpt: string; coverImageUrl: string; publishedAt: string | null }
export interface Article extends ArticleCard { body: string }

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
