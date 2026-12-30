import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { PrismaService } from '../prisma/prisma.service';

/**
 * IndexNow (Bing, Yandex...): báo cho công cụ tìm kiếm ngay khi sản phẩm, bài viết, landing, danh mục thay đổi, thay vì
 * chờ bot tự ghé. Google không dùng IndexNow (bên Google vẫn gửi link trong Search Console).
 * Khóa không phải bí mật: công cụ tìm kiếm đọc tệp FE/public/{INDEXNOW_KEY}.txt ở gốc web để xác nhận chủ web.
 */
export const INDEXNOW_KEY = '103a4875b0e592df9e999aebd8c641c0';
export const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';
/** Mỗi lần gửi tối đa 10.000 link (giới hạn của IndexNow). */
const MAX_URLS = 10_000;
const INTERVAL_MS = 5 * 60_000;

export interface ChangedPages { products: string[]; articles: string[]; landings: string[]; categories: string[] }

/** Link cần báo: trang đã đổi (cả trang vừa ẩn/xóa, để công cụ tìm kiếm thấy 404 và bỏ) và trang danh sách chứa chúng. */
export function changedPaths(c: ChangedPages): string[] {
  const paths = [
    ...c.products.map((s) => `/products/${s}`),
    ...c.articles.map((s) => `/news/${s}`),
    ...c.landings.map((s) => `/landing/${s}`),
    ...c.categories.map((s) => `/categories/${s}`),
    ...(c.products.length ? ['/products'] : []),
    ...(c.articles.length ? ['/news'] : []),
  ];
  return [...new Set(paths)].slice(0, MAX_URLS);
}

export function indexNowPayload(base: string, paths: string[]) {
  return { host: new URL(base).host, key: INDEXNOW_KEY, keyLocation: `${base}/${INDEXNOW_KEY}.txt`, urlList: paths.map((p) => `${base}${p}`) };
}

/**
 * Cứ 5 phút xem các trang đổi từ lần gửi trước (cột updated_at) rồi gửi một lần. Chỉ chạy khi web cho lập chỉ mục
 * (SEO_INDEX=true) và địa chỉ là https: bản chạy ở máy, Docker, test không báo link localhost ra ngoài.
 * shortcut: mốc "lần gửi trước" giữ trong bộ nhớ (app khởi động lại thì tính từ lúc khởi động), nên sửa ngay trước lúc
 * app tắt có thể không được báo; bot vẫn tự ghé qua sitemap. Cần chắc chắn hơn thì lưu mốc vào database.
 */
@Injectable()
export class IndexNowService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(IndexNowService.name);
  private timer: NodeJS.Timeout | null = null;
  private since = new Date();
  private running = false;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.config.seoIndex || !this.config.publicBaseUrl.startsWith('https://')) return;
    this.timer = setInterval(() => void this.tick(), INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    const now = new Date();
    try {
      const where = { updatedAt: { gt: this.since, lte: now } };
      const select = { slug: true } as const;
      const [products, articles, landings, categories] = await Promise.all([
        this.prisma.product.findMany({ where, select, take: MAX_URLS }),
        this.prisma.article.findMany({ where, select, take: MAX_URLS }),
        this.prisma.landingPage.findMany({ where, select, take: MAX_URLS }),
        this.prisma.category.findMany({ where, select, take: MAX_URLS }),
      ]);
      const paths = changedPaths({ products: products.map((r) => r.slug), articles: articles.map((r) => r.slug), landings: landings.map((r) => r.slug), categories: categories.map((r) => r.slug) });
      if (paths.length) {
        const r = await fetch(INDEXNOW_ENDPOINT, {
          method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' },
          body: JSON.stringify(indexNowPayload(this.config.publicBaseUrl, paths)), signal: AbortSignal.timeout(10_000),
        });
        // 200/202: đã nhận. Lỗi khác: giữ mốc cũ để lượt sau gửi lại.
        if (!r.ok) throw new Error(`IndexNow trả ${r.status}`);
        this.logger.log(`IndexNow: đã báo ${paths.length} link`);
      }
      this.since = now;
    } catch (e) {
      this.logger.warn(`IndexNow lỗi, gửi lại lượt sau: ${e instanceof Error ? e.message : e}`);
    } finally {
      this.running = false;
    }
  }
}
