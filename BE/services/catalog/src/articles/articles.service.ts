import { Inject, Injectable } from '@nestjs/common';
import { AppException } from '@phucvi/shared-library/api';
import { PrismaCrudService } from '@phucvi/shared-library/crud';
import { slugify } from '@phucvi/shared-library/utils';
import type { Article } from '../../generated/client';
import { makeUniqueSlug } from '../common/validators';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateArticleDto, UpdateArticleDto } from './dto';

export const ARTICLES_SERVICE = Symbol('ARTICLES_SERVICE');

export const toArticleView = (a: Article) => ({
  id: a.id, slug: a.slug, title: a.title, category: a.category, excerpt: a.excerpt, coverImageUrl: a.coverImageUrl, body: a.body,
  isPublished: a.isPublished, publishedAt: a.publishedAt, createdAt: a.createdAt,
});

/** Bản khách thấy ở danh sách: không kèm thân bài. */
const toPublicCard = (a: Article) => ({
  slug: a.slug, title: a.title, category: a.category, excerpt: a.excerpt, coverImageUrl: a.coverImageUrl, publishedAt: a.publishedAt,
});

const isUnique = (e: unknown) => (e as { code?: string }).code === 'P2002';

/** Admin quản lý bài viết tin tức. Xóa là xóa hẳn; muốn tạm ẩn thì tắt isPublished. */
@Injectable()
export class ArticlesService extends PrismaCrudService<Article, CreateArticleDto, UpdateArticleDto> {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {
    super(prisma.article, {
      label: 'bài viết',
      sortableFields: ['publishedAt', 'createdAt', 'title'],
      defaultSort: '-createdAt',
      filterableFields: { isPublished: 'boolean' },
      searchableFields: ['title', 'slug', 'category'],
    });
  }

  protected override toResponse(a: Article) {
    return toArticleView(a);
  }

  override async create(dto: CreateArticleDto) {
    const slug = dto.slug ?? (await makeUniqueSlug(slugify(dto.title), 'bai-viet', async (s) => (await this.prisma.article.count({ where: { slug: s } })) > 0));
    const isPublished = dto.isPublished ?? false;
    try {
      return toArticleView(await this.prisma.article.create({
        data: { slug, title: dto.title, category: dto.category, excerpt: dto.excerpt, coverImageUrl: dto.coverImageUrl, body: dto.body, isPublished, publishedAt: isPublished ? new Date() : null },
      }));
    } catch (e) {
      if (isUnique(e)) throw AppException.conflict('Slug bài viết đã tồn tại');
      throw e;
    }
  }

  override async update(id: string, dto: UpdateArticleDto) {
    const current = await this.findOrThrow(id);
    // Ngày đăng đặt một lần, lúc bật hiển thị đầu tiên; tắt rồi bật lại không đổi ngày.
    const publishedAt = dto.isPublished && !current.publishedAt ? new Date() : undefined;
    try {
      return toArticleView(await this.prisma.article.update({
        where: { id },
        data: { slug: dto.slug, title: dto.title, category: dto.category, excerpt: dto.excerpt, coverImageUrl: dto.coverImageUrl, body: dto.body, isPublished: dto.isPublished, publishedAt },
      }));
    } catch (e) {
      if (isUnique(e)) throw AppException.conflict('Slug bài viết đã tồn tại');
      throw e;
    }
  }

  /** Khách thấy: bài đang bật, mới nhất trước. `limit` tối đa 50. */
  async listPublic(limit = 50) {
    const rows = await this.prisma.article.findMany({
      where: { isPublished: true }, orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }], take: Math.min(Math.max(limit, 1), 50),
    });
    return rows.map(toPublicCard);
  }

  async getPublic(slug: string) {
    const a = await this.prisma.article.findFirst({ where: { slug, isPublished: true } });
    if (!a) throw AppException.notFound('Bài viết không tồn tại');
    return { ...toPublicCard(a), body: a.body };
  }
}
