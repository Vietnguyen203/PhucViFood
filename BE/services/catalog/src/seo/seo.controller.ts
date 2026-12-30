import { Controller, Get, Inject, Module, Query, Res } from '@nestjs/common';
import { ParamTypes } from '@phucvi/shared-library/api';
import { Public } from '@phucvi/shared-library/auth';
import type { Response } from 'express';
import { PublicProductsService } from '../products/products.service';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { PrismaService } from '../prisma/prisma.service';
import { buildRobots, buildSitemap, STATIC_PATHS, type SitemapEntry } from './sitemap';
import { formatVnd } from '@phucvi/shared-library/mail';
import { infoPageKey } from '../site-contents/site-contents.module';
import { IndexNowService } from './indexnow';
import type { InfoPage, InfoPageSlug } from '../site-contents/dto';
import { absoluteUrl, buildPageHtml, buildShareHtml, categoryDescription, DEFAULT_SHARE_IMAGE, formatTitle, cleanDescription, infoDescription, INFO_DEFAULT_TITLES, pageTarget, passPath, productDescription, sharedPath, shareTarget, SITE_DESCRIPTION, STATIC_PAGES, type PageContent, type PageTarget, type ShareMeta } from './share';

type PageData = Pick<ShareMeta, 'title' | 'description' | 'image' | 'type'> & { price?: number; links?: PageContent['links'] };
/** Số link tối đa trong khối nội dung của trang danh sách. */
const LIST_LINKS = 200;

/** index.html của web, nhớ 60 giây: deploy giao diện mới thì tên tệp assets đổi, không giữ lâu bản cũ. */
let indexCache: { html: string; at: number } | null = null;
const INDEX_TTL_MS = 60_000;

/**
 * sitemap.xml và robots.txt cho công cụ tìm kiếm. Trả thẳng XML/văn bản (không bọc `data`).
 * Cửa hàng công bố ở /sitemap.xml và /robots.txt (Caddy và Vite chuyển hai đường dẫn này vào đây).
 */
@Public()
@Controller('public/seo')
class SeoController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get('sitemap.xml') @ParamTypes(Object)
  async sitemap(@Res() res: Response) {
    const [products, categories, articles, landings] = await Promise.all([
      this.prisma.product.findMany({ where: { deletedAt: null, ...PublicProductsService.VISIBLE }, select: { slug: true, updatedAt: true }, orderBy: { slug: 'asc' }, take: 40_000 }),
      this.prisma.category.findMany({ where: { isActive: true, deletedAt: null }, select: { slug: true, updatedAt: true }, orderBy: { slug: 'asc' }, take: 2_000 }),
      this.prisma.article.findMany({ where: { isPublished: true }, select: { slug: true, updatedAt: true }, orderBy: { slug: 'asc' }, take: 5_000 }),
      this.prisma.landingPage.findMany({ where: { isPublished: true }, select: { slug: true, updatedAt: true }, orderBy: { slug: 'asc' }, take: 1_000 }),
    ]);
    const entries: SitemapEntry[] = [
      ...STATIC_PATHS.map((path) => ({ path })),
      ...categories.map((c) => ({ path: `/categories/${c.slug}`, lastmod: c.updatedAt })),
      ...products.map((p) => ({ path: `/products/${p.slug}`, lastmod: p.updatedAt })),
      ...articles.map((a) => ({ path: `/news/${a.slug}`, lastmod: a.updatedAt })),
      ...landings.map((l) => ({ path: `/landing/${l.slug}`, lastmod: l.updatedAt })),
    ];
    res.type('application/xml; charset=utf-8').setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buildSitemap(this.config.publicBaseUrl, entries));
  }

  /** Mã GA4 và Meta Pixel để giao diện gắn công cụ đo lường (chỉ chạy sau khi khách đồng ý cookie). Đổi ở biến môi trường, không cần build lại giao diện. */
  @Get('analytics') @ParamTypes()
  analytics() {
    return this.config.analytics;
  }

  /**
   * Trang có thẻ xem trước (og:title, og:image...) cho bot chia sẻ link: `?path=/products/{slug}` (hoặc /news, /landing,
   * link CTV /r/{mã}&to=/products/{slug}). .htaccess/Caddy chỉ chuyển bot vào đây, xem share.ts.
   */
  @Get('share') @ParamTypes(Object, Object)
  async share(@Query() query: Record<string, unknown>, @Res() res: Response) {
    const raw = typeof query.path === 'string' ? query.path : '/';
    const path = raw.length <= 300 && /^\/[\w\-.~%/]*$/.test(raw) ? raw : '/';
    const target = shareTarget(path, typeof query.to === 'string' ? query.to : undefined);
    const base = this.config.publicBaseUrl;
    const page = await this.loadPage(target);
    const shared = sharedPath(path, query);
    res.type('text/html; charset=utf-8').setHeader('Cache-Control', 'public, max-age=600');
    res.send(buildShareHtml({
      title: formatTitle(page?.title),
      description: cleanDescription(page?.description) || SITE_DESCRIPTION,
      image: absoluteUrl(page?.image, base) ?? absoluteUrl(DEFAULT_SHARE_IMAGE, base),
      type: page?.type ?? 'website',
      url: `${base}${shared}`,
      passPath: passPath(shared),
    }));
  }

  /**
   * Trang cho bot tìm kiếm (Googlebot, Bingbot, Cốc Cốc...): sản phẩm, bài viết, landing, danh mục, trang thông tin,
   * /products, /news, /affiliate. Trả index.html của web đã điền sẵn tiêu đề, mô tả, canonical và nội dung chính
   * (share.ts, buildPageHtml). .htaccess/Caddy chỉ chuyển bot tìm kiếm vào đây.
   * Không lấy được index.html thì chuyển về trang thường (?pv=1), như khi chưa có đường này.
   */
  @Get('page') @ParamTypes(Object, Object)
  async page(@Query() query: Record<string, unknown>, @Res() res: Response) {
    const raw = typeof query.path === 'string' ? query.path : '/';
    const path = raw.length <= 300 && /^\/[\w\-.~%/]*$/.test(raw) ? raw : '/';
    const target = pageTarget(path);
    const index = await this.indexHtml();
    if (!index || target.kind === 'other') return res.redirect(302, passPath(path));
    const page = await this.loadPage(target);
    const base = this.config.publicBaseUrl;
    // Sản phẩm/bài không có (hoặc đã ẩn): 404 để Google bỏ khỏi chỉ mục; web vẫn hiện trang "Không tìm thấy".
    const html = page && buildPageHtml(index, {
      title: formatTitle(page.title),
      heading: page.title,
      description: cleanDescription(page.description) || SITE_DESCRIPTION,
      image: absoluteUrl(page.image, base) ?? absoluteUrl(DEFAULT_SHARE_IMAGE, base),
      type: page.type,
      url: `${base}${path.replace(/\/+$/, '')}`,
      price: page.price != null ? formatVnd(page.price) : undefined,
      links: page.links,
    });
    if (page && !html) return res.redirect(302, passPath(path));
    res.status(page ? 200 : 404).type('text/html; charset=utf-8').setHeader('Cache-Control', 'public, max-age=300');
    res.send(html ?? index);
  }

  /** Dữ liệu trang để dựng thẻ meta: sản phẩm đang bán, bài viết/landing đã đăng, danh mục đang bật...; không có thì null. */
  private async loadPage(target: PageTarget): Promise<PageData | null> {
    if (target.kind === 'product') {
      const p = await this.prisma.product.findFirst({
        where: { slug: target.slug, deletedAt: null, ...PublicProductsService.VISIBLE },
        select: { name: true, unit: true, price: true, description: true, imageUrl: true },
      });
      return p && { title: p.name, description: productDescription({ ...p, price: Number(p.price) }), image: p.imageUrl, type: 'product', price: Number(p.price) };
    }
    if (target.kind === 'article') {
      const a = await this.prisma.article.findFirst({ where: { slug: target.slug, isPublished: true }, select: { title: true, excerpt: true, coverImageUrl: true } });
      return a && { title: a.title, description: a.excerpt, image: a.coverImageUrl, type: 'article' };
    }
    if (target.kind === 'landing') {
      const l = await this.prisma.landingPage.findFirst({ where: { slug: target.slug, isPublished: true }, select: { title: true, seoDescription: true, coverImageUrl: true } });
      return l && { title: l.title, description: l.seoDescription ?? '', image: l.coverImageUrl, type: 'website' };
    }
    if (target.kind === 'category') {
      const c = await this.prisma.category.findFirst({ where: { slug: target.slug, isActive: true, deletedAt: null }, select: { id: true, name: true } });
      return c && { title: c.name, description: categoryDescription(c.name), image: null, type: 'website', links: await this.productLinks(c.id) };
    }
    if (target.kind === 'products') return { ...STATIC_PAGES.products, image: null, type: 'website', links: await this.productLinks() };
    if (target.kind === 'news') {
      const articles = await this.prisma.article.findMany({ where: { isPublished: true }, select: { slug: true, title: true }, orderBy: { publishedAt: 'desc' }, take: LIST_LINKS });
      return { ...STATIC_PAGES.news, image: null, type: 'website', links: articles.map((a) => ({ href: `/news/${a.slug}`, text: a.title })) };
    }
    if (target.kind === 'affiliate') return { ...STATIC_PAGES.affiliate, image: null, type: 'website' };
    if (target.kind === 'info') {
      const row = await this.prisma.siteContent.findUnique({ where: { key: infoPageKey(target.slug as InfoPageSlug) } });
      const saved = row?.value as unknown as InfoPage | undefined;
      return { title: saved?.title ?? INFO_DEFAULT_TITLES[target.slug], description: saved ? infoDescription(saved.body) : '', image: null, type: 'website' };
    }
    return null;
  }

  /** Link tới các sản phẩm đang bán (của một danh mục nếu có). */
  private async productLinks(categoryId?: string): Promise<PageContent['links']> {
    const products = await this.prisma.product.findMany({
      where: { deletedAt: null, ...PublicProductsService.VISIBLE, ...(categoryId ? { categoryId } : {}) },
      select: { slug: true, name: true }, orderBy: { createdAt: 'desc' }, take: LIST_LINKS,
    });
    return products.map((p) => ({ href: `/products/${p.slug}`, text: p.name }));
  }

  /** index.html đang chạy của web (lấy qua HTTP từ PUBLIC_BASE_URL); lỗi thì null. */
  private async indexHtml(): Promise<string | null> {
    if (indexCache && Date.now() - indexCache.at < INDEX_TTL_MS) return indexCache.html;
    try {
      const r = await fetch(`${this.config.publicBaseUrl}/index.html`, { signal: AbortSignal.timeout(3000) });
      const html = r.ok ? await r.text() : '';
      if (!html.includes('<div id="root"></div>')) return null;
      indexCache = { html, at: Date.now() };
      return html;
    } catch {
      return null;
    }
  }

  @Get('robots.txt') @ParamTypes(Object)
  robots(@Res() res: Response) {
    res.type('text/plain; charset=utf-8').setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buildRobots(this.config.publicBaseUrl, this.config.seoIndex));
  }
}

@Module({ controllers: [SeoController], providers: [IndexNowService] })
export class SeoModule {}
