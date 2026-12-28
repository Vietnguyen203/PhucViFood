import { Controller, Get, Inject, Module, Query, Res } from '@nestjs/common';
import { ParamTypes } from '@phucvi/shared-library/api';
import { Public } from '@phucvi/shared-library/auth';
import type { Response } from 'express';
import { PublicProductsService } from '../products/products.service';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { PrismaService } from '../prisma/prisma.service';
import { buildRobots, buildSitemap, STATIC_PATHS, type SitemapEntry } from './sitemap';
import { absoluteUrl, buildShareHtml, DEFAULT_SHARE_IMAGE, formatTitle, cleanDescription, passPath, productDescription, sharedPath, shareTarget, SITE_DESCRIPTION, type ShareMeta } from './share';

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
    let page: Pick<ShareMeta, 'title' | 'description' | 'image' | 'type'> | null = null;
    if (target.kind === 'product') {
      const p = await this.prisma.product.findFirst({
        where: { slug: target.slug, deletedAt: null, ...PublicProductsService.VISIBLE },
        select: { name: true, unit: true, price: true, description: true, imageUrl: true },
      });
      if (p) page = { title: p.name, description: productDescription({ ...p, price: Number(p.price) }), image: p.imageUrl, type: 'product' };
    } else if (target.kind === 'article') {
      const a = await this.prisma.article.findFirst({ where: { slug: target.slug, isPublished: true }, select: { title: true, excerpt: true, coverImageUrl: true } });
      if (a) page = { title: a.title, description: a.excerpt, image: a.coverImageUrl, type: 'article' };
    } else if (target.kind === 'landing') {
      const l = await this.prisma.landingPage.findFirst({ where: { slug: target.slug, isPublished: true }, select: { title: true, seoDescription: true, coverImageUrl: true } });
      if (l) page = { title: l.title, description: l.seoDescription ?? '', image: l.coverImageUrl, type: 'website' };
    }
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

  @Get('robots.txt') @ParamTypes(Object)
  robots(@Res() res: Response) {
    res.type('text/plain; charset=utf-8').setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buildRobots(this.config.publicBaseUrl, this.config.seoIndex));
  }
}

@Module({ controllers: [SeoController] })
export class SeoModule {}
