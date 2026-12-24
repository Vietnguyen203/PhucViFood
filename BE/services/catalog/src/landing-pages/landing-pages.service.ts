import { Inject, Injectable } from '@nestjs/common';
import { AppException } from '@phucvi/shared-library/api';
import { LandingThemeCodec } from '@phucvi/shared-library/contracts';
import { PrismaCrudService } from '@phucvi/shared-library/crud';
import { slugify } from '@phucvi/shared-library/utils';
import type { LandingPage, Prisma } from '@phucvi/database';
import { makeUniqueSlug } from '../common/validators';
import { PrismaService } from '../prisma/prisma.service';
import { PRODUCT_INCLUDE, PublicProductsService, toPublicProductView } from '../products/products.service';
import { productSearchText } from '../products/search-text';
import { parseLandingBlocks, type LandingBlock } from './blocks';
import type { CreateLandingPageDto, UpdateLandingPageDto } from './dto';

export const LANDING_PAGES_SERVICE = Symbol('LANDING_PAGES_SERVICE');

/** Khối sản phẩm lấy theo danh mục mà admin không đặt số lượng thì hiện chừng này. */
const DEFAULT_CATEGORY_LIMIT = 8;

const blocksOf = (p: LandingPage): LandingBlock[] => (Array.isArray(p.blocks) ? (p.blocks as unknown as LandingBlock[]) : []);

export const toLandingPageView = (p: LandingPage) => ({
  id: p.id, slug: p.slug, title: p.title, seoDescription: p.seoDescription, coverImageUrl: p.coverImageUrl,
  backgroundImageUrl: p.backgroundImageUrl, backgroundOpacity: p.backgroundOpacity, theme: LandingThemeCodec.toName(p.theme), blocks: blocksOf(p),
  isPublished: p.isPublished, publishedAt: p.publishedAt, createdAt: p.createdAt, updatedAt: p.updatedAt,
});

const isUnique = (e: unknown) => (e as { code?: string }).code === 'P2002';

/**
 * Set quà có giá trên thẻ = combo của trang (đồng bộ một chiều từ trang sang sản phẩm): thẻ chưa có sản phẩm thì tạo combo
 * gắn với trang (tên, ảnh, giá theo thẻ) và ghi productSlug vào thẻ; thẻ đã có combo của trang thì cập nhật tên, ảnh, giá.
 * Thẻ chọn sản phẩm của cửa hàng chung thì giữ nguyên sản phẩm đó (giá lấy từ sản phẩm). Trả các khối đã ghi productSlug.
 */
async function syncCardProducts(tx: Prisma.TransactionClient, landingPageId: string, blocks: LandingBlock[]): Promise<LandingBlock[]> {
  const out: LandingBlock[] = [];
  for (const b of blocks) {
    if (b.type !== 'links') { out.push(b); continue; }
    const items: typeof b.items = [];
    for (const it of b.items) {
      if (it.price === undefined) { items.push(it); continue; }
      const linked = it.productSlug ? await tx.product.findFirst({ where: { slug: it.productSlug, deletedAt: null } }) : null;
      if (linked && linked.landingPageId !== landingPageId) { items.push(it); continue; }
      const data = { name: it.label, imageUrl: it.imageUrl ?? null, price: BigInt(it.price), originalPrice: it.originalPrice === undefined ? null : BigInt(it.originalPrice) };
      if (linked) {
        await tx.product.update({ where: { id: linked.id }, data: { ...data, searchText: productSearchText({ ...linked, name: it.label }) } });
        items.push(it);
        continue;
      }
      const slug = await makeUniqueSlug(slugify(it.label), 'set-qua', async (s) => (await tx.product.count({ where: { slug: s } })) > 0);
      await tx.product.create({ data: { ...data, slug, landingPageId, isCombo: true, searchText: productSearchText({ name: it.label, slug }) } });
      items.push({ ...it, productSlug: slug });
    }
    out.push({ ...b, items });
  }
  return out;
}

const blocksJson = (blocks: LandingBlock[]) => blocks as unknown as Prisma.InputJsonValue;

function checkBlocks(input: unknown): LandingBlock[] {
  const r = parseLandingBlocks(input);
  if (!r.ok) throw AppException.validation([{ field: 'blocks', messages: r.errors }]);
  return r.blocks;
}

/** "" nghĩa là xóa giá trị; undefined là không đổi. */
const nullable = (v: string | undefined) => (v === undefined ? undefined : v || null);

/** Admin ghép landing page từ các khối. Xóa là xóa hẳn (sản phẩm tạo từ trang chuyển sang ẩn); muốn tạm ẩn thì tắt isPublished. */
@Injectable()
export class LandingPagesService extends PrismaCrudService<LandingPage, CreateLandingPageDto, UpdateLandingPageDto> {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {
    super(prisma.landingPage, {
      label: 'landing page',
      sortableFields: ['createdAt', 'updatedAt', 'title'],
      defaultSort: '-createdAt',
      filterableFields: { isPublished: 'boolean' },
      searchableFields: ['title', 'slug'],
    });
  }

  protected override toResponse(p: LandingPage) {
    return toLandingPageView(p);
  }

  override async create(dto: CreateLandingPageDto) {
    const blocks = checkBlocks(dto.blocks);
    const slug = dto.slug ?? (await makeUniqueSlug(slugify(dto.title), 'trang', async (s) => (await this.prisma.landingPage.count({ where: { slug: s } })) > 0));
    const isPublished = dto.isPublished ?? false;
    try {
      return toLandingPageView(await this.prisma.$transaction(async (tx) => {
        const page = await tx.landingPage.create({
          data: {
            slug, title: dto.title, seoDescription: nullable(dto.seoDescription) ?? null, coverImageUrl: nullable(dto.coverImageUrl) ?? null,
            backgroundImageUrl: nullable(dto.backgroundImageUrl) ?? null, backgroundOpacity: dto.backgroundOpacity,
            blocks: blocksJson(blocks), isPublished, publishedAt: isPublished ? new Date() : null,
            theme: LandingThemeCodec.toCode(dto.theme ?? 'DEFAULT'),
          },
        });
        // Set quà cần mã trang nên tạo sau trang, rồi ghi lại khối đã có productSlug.
        return tx.landingPage.update({ where: { id: page.id }, data: { blocks: blocksJson(await syncCardProducts(tx, page.id, blocks)) } });
      }));
    } catch (e) {
      if (isUnique(e)) throw AppException.conflict('Slug landing page đã tồn tại');
      throw e;
    }
  }

  override async update(id: string, dto: UpdateLandingPageDto) {
    const current = await this.findOrThrow(id);
    const blocks = dto.blocks === undefined ? undefined : checkBlocks(dto.blocks);
    // Ngày đăng đặt một lần, lúc bật hiển thị đầu tiên.
    const publishedAt = dto.isPublished && !current.publishedAt ? new Date() : undefined;
    try {
      return toLandingPageView(await this.prisma.$transaction(async (tx) => tx.landingPage.update({
        where: { id },
        data: {
          slug: dto.slug, title: dto.title, seoDescription: nullable(dto.seoDescription), coverImageUrl: nullable(dto.coverImageUrl),
          backgroundImageUrl: nullable(dto.backgroundImageUrl), backgroundOpacity: dto.backgroundOpacity,
          blocks: blocks === undefined ? undefined : blocksJson(await syncCardProducts(tx, id, blocks)), isPublished: dto.isPublished, publishedAt,
          theme: dto.theme === undefined ? undefined : LandingThemeCodec.toCode(dto.theme),
        },
      })));
    } catch (e) {
      if (isUnique(e)) throw AppException.conflict('Slug landing page đã tồn tại');
      throw e;
    }
  }

  /** Xóa trang: set quà tạo từ trang chuyển sang ẩn (không xóa vì đơn cũ vẫn tham chiếu), rồi mới xóa trang. */
  override async remove(id: string) {
    await this.findOrThrow(id);
    await this.prisma.$transaction([
      this.prisma.product.updateMany({ where: { landingPageId: id }, data: { isVisible: false, landingPageId: null } }),
      this.prisma.landingPage.delete({ where: { id } }),
    ]);
    return { id, deleted: true as const };
  }

  /** Khách xem: chỉ trang đang bật; khối sản phẩm kèm sẵn sản phẩm đang bán. */
  async getPublic(slug: string) {
    const p = await this.prisma.landingPage.findFirst({ where: { slug: slug.toLowerCase(), isPublished: true } });
    if (!p) throw AppException.notFound('Trang không tồn tại');
    return this.resolved(p);
  }

  /** Admin xem trước (kể cả bản nháp), dữ liệu giống hệt khách thấy. */
  async preview(id: string) {
    return this.resolved(await this.findOrThrow(id));
  }

  private async resolved(p: LandingPage) {
    const blocks = await Promise.all(blocksOf(p).map(async (b) => {
      if (b.type === 'products') return { ...b, products: await this.productsFor(b) };
      if (b.type === 'categories') return { ...b, items: await this.categoriesFor(b) };
      if (b.type === 'links') return { ...b, items: await this.linkProductsFor(b, p.id) };
      return b;
    }));
    return { slug: p.slug, title: p.title, seoDescription: p.seoDescription, coverImageUrl: p.coverImageUrl, backgroundImageUrl: p.backgroundImageUrl, backgroundOpacity: p.backgroundOpacity, theme: LandingThemeCodec.toName(p.theme), publishedAt: p.publishedAt, updatedAt: p.updatedAt, blocks };
  }

  /** Thẻ danh mục kèm tên, ảnh của danh mục, giữ thứ tự admin xếp; bỏ danh mục đã ẩn hoặc đã xóa. Ảnh admin đặt riêng được ưu tiên. */
  private async categoriesFor(b: Extract<LandingBlock, { type: 'categories' }>) {
    if (b.items.length === 0) return [];
    const rows = await this.prisma.category.findMany({
      where: { slug: { in: b.items.map((i) => i.categorySlug) }, isActive: true, deletedAt: null }, select: { slug: true, name: true, imageUrl: true },
    });
    const bySlug = new Map(rows.map((r) => [r.slug, r]));
    return b.items.flatMap((it) => {
      const c = bySlug.get(it.categorySlug);
      return c ? [{ ...it, name: c.name, imageUrl: it.imageUrl ?? c.imageUrl ?? undefined }] : [];
    });
  }

  /**
   * Thẻ set quà kèm sản phẩm bán (giá, còn hàng) nếu thẻ có productSlug và sản phẩm còn bán. Sản phẩm của chính trang này vẫn kèm
   * khi trang đang tắt, để admin xem trước thấy giá (khách không vào được trang tắt).
   */
  private async linkProductsFor(b: Extract<LandingBlock, { type: 'links' }>, landingPageId: string) {
    const slugs = b.items.flatMap((i) => (i.productSlug ? [i.productSlug] : []));
    if (slugs.length === 0) return b.items;
    const rows = await this.prisma.product.findMany({
      where: {
        slug: { in: slugs }, deletedAt: null, isVisible: true,
        AND: [
          PublicProductsService.VISIBLE.AND[0],
          { OR: [{ landingPageId: null }, { landingPageId }, { landingPage: { isPublished: true } }] },
        ],
      },
      include: PRODUCT_INCLUDE,
    });
    const bySlug = new Map(rows.map((r) => [r.slug, toPublicProductView(r)]));
    return b.items.map((i) => (i.productSlug && bySlug.has(i.productSlug) ? { ...i, product: bySlug.get(i.productSlug) } : i));
  }

  /** Sản phẩm chọn tay giữ thứ tự admin xếp (bỏ sản phẩm đã ẩn, xóa); không có thì lấy mới nhất trong danh mục. */
  private async productsFor(b: Extract<LandingBlock, { type: 'products' }>) {
    const include = PRODUCT_INCLUDE;
    const visible = { deletedAt: null, ...PublicProductsService.VISIBLE };
    if (b.productSlugs?.length) {
      const rows = await this.prisma.product.findMany({ where: { slug: { in: b.productSlugs }, ...visible }, include });
      const bySlug = new Map(rows.map((r) => [r.slug, r]));
      return b.productSlugs.flatMap((s) => (bySlug.has(s) ? [toPublicProductView(bySlug.get(s)!)] : [])).slice(0, b.limit ?? b.productSlugs.length);
    }
    if (!b.categorySlug) return [];
    const rows = await this.prisma.product.findMany({
      where: { ...visible, category: { slug: b.categorySlug, isActive: true, deletedAt: null } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: b.limit ?? DEFAULT_CATEGORY_LIMIT, include,
    });
    return rows.map(toPublicProductView);
  }
}
