import { stringList } from '../common/json';
import { normalizeQuantityDiscounts, readQuantityDiscounts } from './quantity-discounts';
import { productSearchText } from './search-text';
import { Inject, Injectable } from '@nestjs/common';
import { AppException } from '@phucvi/shared-library/api';
import { StockMovementReasonCode } from '@phucvi/shared-library/contracts';
import { PrismaCrudService } from '@phucvi/shared-library/crud';
import { slugify } from '@phucvi/shared-library/utils';
import type { Category, LandingPage, Prisma, Product, ProductComboItem, ProductVariant } from '@phucvi/database';
import { makeUniqueSlug } from '../common/validators';
import { PrismaService } from '../prisma/prisma.service';
import type { ComboItemDto, CreateProductDto, UpdateProductDto } from './dto';
import { cheapest, comboKey, normalizeVariants, readOptions, type NormalizedVariant, type OptionGroup } from './variants';

export const PRODUCTS_SERVICE = Symbol('PRODUCTS_SERVICE');
export const PUBLIC_PRODUCTS_SERVICE = Symbol('PUBLIC_PRODUCTS_SERVICE');

type ComboMember = Pick<Product, 'id' | 'name' | 'slug' | 'imageUrl' | 'unit' | 'isVisible' | 'deletedAt'>;
type ProductWithCategory = Product & {
  category?: Pick<Category, 'id' | 'name' | 'slug'> | null;
  landingPage?: Pick<LandingPage, 'id' | 'title' | 'isPublished'> | null;
  comboItems?: (ProductComboItem & { product: ComboMember })[];
  variants?: ProductVariant[];
};

/** Kèm danh mục và (với combo) các món bên trong theo thứ tự admin xếp. */
export const PRODUCT_INCLUDE = {
  category: { select: { id: true, name: true, slug: true } },
  landingPage: { select: { id: true, title: true, isPublished: true } },
  comboItems: {
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    include: { product: { select: { id: true, name: true, slug: true, imageUrl: true, unit: true, isVisible: true, deletedAt: true } } },
  },
  variants: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] },
} satisfies Prisma.ProductInclude;

/** Nhóm lựa chọn và các tổ hợp có bán (mỗi tổ hợp một giá). Sản phẩm không có lựa chọn: hai mảng rỗng. */
const variantFields = (p: ProductWithCategory) => ({
  options: readOptions(p.options),
  variants: (p.variants ?? []).map((v) => ({
    id: v.id, optionValues: stringList(v.optionValues), price: v.price, originalPrice: v.originalPrice, discountPercent: discountPercent(v.price, v.originalPrice), sku: v.sku,
  })),
});

/**
 * Món trong combo. Khách: món đã ẩn hoặc đã xóa vẫn hiện tên (set vẫn gồm món đó) nhưng không có slug để không dẫn tới trang 404.
 */
const comboView = (p: ProductWithCategory, forPublic: boolean) =>
  (p.comboItems ?? []).map((i) => ({
    productId: i.productId, name: i.product.name, imageUrl: i.product.imageUrl, unit: i.product.unit, quantity: i.quantity,
    slug: forPublic && (!i.product.isVisible || i.product.deletedAt) ? null : i.product.slug,
  }));

const categoryView = (c?: Pick<Category, 'id' | 'name' | 'slug'>) => (c ? { id: c.id, name: c.name, slug: c.slug } : undefined);

/** Phần trăm giảm so với giá gốc (làm tròn xuống), 0 nếu không giảm. */
export function discountPercent(price: bigint, originalPrice: bigint | null): number {
  if (originalPrice === null || originalPrice <= price || originalPrice === 0n) return 0;
  return Number(((originalPrice - price) * 100n) / originalPrice);
}

/** Dữ liệu cho admin: đủ mọi trường, gồm tồn kho chính xác. */
export const toAdminProductView = (p: ProductWithCategory) => ({
  id: p.id, categoryId: p.categoryId, category: categoryView(p.category ?? undefined),
  name: p.name, slug: p.slug, sku: p.sku, description: p.description, unit: p.unit,
  price: p.price, originalPrice: p.originalPrice, discountPercent: discountPercent(p.price, p.originalPrice),
  imageUrl: p.imageUrl, galleryUrls: stringList(p.galleryUrls), videoUrls: stringList(p.videoUrls), quantityDiscounts: readQuantityDiscounts(p.quantityDiscounts), stockQuantity: p.stockQuantity, isVisible: p.isVisible, isFeatured: p.isFeatured,
  isCombo: p.isCombo, comboItems: comboView(p, false), ...variantFields(p),
  landingPageId: p.landingPageId, landingPage: p.landingPage ? { id: p.landingPage.id, title: p.landingPage.title, isPublished: p.landingPage.isPublished } : null,
  createdAt: p.createdAt, updatedAt: p.updatedAt,
});

/** Dữ liệu cho khách xem hàng: chỉ biết còn hàng hay không, không lộ số tồn kho. */
export const toPublicProductView = (p: ProductWithCategory) => ({
  id: p.id, name: p.name, slug: p.slug, sku: p.sku, description: p.description, unit: p.unit,
  price: p.price, originalPrice: p.originalPrice, discountPercent: discountPercent(p.price, p.originalPrice),
  imageUrl: p.imageUrl, galleryUrls: stringList(p.galleryUrls), videoUrls: stringList(p.videoUrls), quantityDiscounts: readQuantityDiscounts(p.quantityDiscounts), inStock: p.stockQuantity > 0, category: categoryView(p.category ?? undefined),
  isCombo: p.isCombo, comboItems: comboView(p, true), ...variantFields(p),
});

/** Bỏ ảnh trùng, giữ thứ tự lần đầu xuất hiện. */
export const uniqueUrls = (urls: string[] | undefined): string[] => [...new Set(urls ?? [])];

const isUnique = (e: unknown) => (e as { code?: string }).code === 'P2002';

function uniqueMessage(e: unknown): string {
  const target = JSON.stringify((e as { meta?: { target?: unknown } }).meta?.target ?? '');
  return target.includes('sku') ? 'SKU đã được dùng cho sản phẩm khác' : 'Slug sản phẩm đã tồn tại';
}

const comboError = (message: string) => AppException.validation([{ field: 'comboItems', messages: [message] }]);

/** Bản ghi combo_items để tạo, theo đúng thứ tự gửi lên. */
const comboRows = (comboId: string, items: ComboItemDto[]) =>
  items.map((i, idx) => ({ comboId, productId: i.productId, quantity: i.quantity, sortOrder: idx }));

function assertPrices(price: number | bigint, originalPrice: number | bigint | null | undefined): void {
  if (originalPrice !== null && originalPrice !== undefined && BigInt(originalPrice) < BigInt(price)) {
    throw AppException.validation([{ field: 'originalPrice', messages: ['giá gốc phải từ giá bán trở lên'] }]);
  }
}

/**
 * Ghi lại toàn bộ tổ hợp của sản phẩm: tổ hợp cũ (cùng id, hoặc cùng bộ giá trị) giữ nguyên mã để giỏ hàng của khách vẫn dùng được,
 * tổ hợp không còn thì xóa (đơn cũ đã lưu tên và giá). Trả giá thấp nhất để ghi vào sản phẩm.
 */
async function syncVariants(tx: Prisma.TransactionClient, productId: string, variants: NormalizedVariant[]) {
  const existing = await tx.productVariant.findMany({ where: { productId } });
  const byId = new Map(existing.map((v) => [v.id, v]));
  const byKey = new Map(existing.map((v) => [comboKey(stringList(v.optionValues)), v]));
  const keep = new Set<string>();
  const plan = variants.map((v) => {
    const match = (v.id && byId.get(v.id)) || byKey.get(comboKey(v.optionValues));
    const id = match && !keep.has(match.id) ? match.id : undefined;
    if (id) keep.add(id);
    return { ...v, id };
  });
  // Xóa trước để SKU của tổ hợp bị bỏ có thể dùng lại cho tổ hợp mới.
  await tx.productVariant.deleteMany({ where: { productId, id: { notIn: [...keep] } } });
  for (const v of plan) {
    const data = { optionValues: v.optionValues, price: v.price, originalPrice: v.originalPrice, sku: v.sku, sortOrder: v.sortOrder };
    if (v.id) await tx.productVariant.update({ where: { id: v.id }, data });
    else await tx.productVariant.create({ data: { productId, ...data } });
  }
  return cheapest(variants);
}

const optionsJson = (options: OptionGroup[]) => options as unknown as Prisma.InputJsonValue;

/** Quản trị sản phẩm (ADMIN). Xóa là xóa mềm vì đơn cũ vẫn tham chiếu product_id. */
@Injectable()
export class ProductsService extends PrismaCrudService<ProductWithCategory, CreateProductDto, UpdateProductDto> {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {
    super(prisma.product, {
      label: 'Sản phẩm',
      sortableFields: ['createdAt', 'name', 'price', 'stockQuantity'],
      filterableFields: { categoryId: 'uuid', landingPageId: 'uuid', isVisible: 'boolean', isFeatured: 'boolean', isCombo: 'boolean', price: 'bigint', stockQuantity: 'number', createdAt: 'date' },
      foldedSearchField: 'searchText', // tìm không phân biệt dấu (tên, SKU, slug, quy cách, mô tả)
      softDeleteField: 'deletedAt',
      include: PRODUCT_INCLUDE,
    });
  }

  protected override toResponse(p: ProductWithCategory) {
    return toAdminProductView(p);
  }

  private async assertCategory(categoryId: string): Promise<void> {
    if (!(await this.prisma.category.count({ where: { id: categoryId, deletedAt: null } }))) {
      throw AppException.validation([{ field: 'categoryId', messages: ['danh mục không tồn tại'] }]);
    }
  }

  /**
   * Kiểm tra món trong combo: không trùng, không chứa chính nó, món phải là sản phẩm thường còn tồn tại (không lồng combo).
   * Sản phẩm không phải combo thì không được có món. Combo được để trống món (thành phần ghi ở mô tả hoặc in trên ảnh set).
   */
  private async assertCombo(comboId: string | null, isCombo: boolean, items: ComboItemDto[] | undefined): Promise<void> {
    if (!isCombo) {
      if (items?.length) throw comboError('chỉ combo mới có danh sách món');
      return;
    }
    if (!items?.length) return;
    const ids = items.map((i) => i.productId);
    if (new Set(ids).size !== ids.length) throw comboError('mỗi sản phẩm chỉ chọn một lần, tăng số lượng nếu cần nhiều');
    if (comboId && ids.includes(comboId)) throw comboError('combo không thể chứa chính nó');
    const found = await this.prisma.product.findMany({ where: { id: { in: ids }, deletedAt: null }, select: { id: true, isCombo: true } });
    if (found.length !== ids.length) throw comboError('có món không tồn tại hoặc đã bị xóa');
    if (found.some((p) => p.isCombo)) throw comboError('không đưa combo vào trong combo khác');
  }

  private async assertLandingPage(landingPageId: string): Promise<void> {
    if (!(await this.prisma.landingPage.count({ where: { id: landingPageId } }))) {
      throw AppException.validation([{ field: 'landingPageId', messages: ['landing page không tồn tại'] }]);
    }
  }

  override async create(dto: CreateProductDto) {
    if (dto.categoryId) await this.assertCategory(dto.categoryId);
    if (dto.landingPageId) await this.assertLandingPage(dto.landingPageId);
    assertPrices(dto.price, dto.originalPrice);
    const isCombo = dto.isCombo ?? false;
    await this.assertCombo(null, isCombo, dto.comboItems);
    const opts = normalizeVariants(dto.options ?? [], dto.variants ?? [], isCombo);
    // Có lựa chọn: giá của sản phẩm là giá tổ hợp rẻ nhất (để hiện "từ ..." ở danh sách và lọc theo giá).
    const min = cheapest(opts.variants);
    const slug = dto.slug ?? (await makeUniqueSlug(slugify(dto.name), 'san-pham', async (s) => (await this.prisma.product.count({ where: { slug: s } })) > 0));
    const stock = dto.stockQuantity ?? 0;
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const p = await tx.product.create({
          data: {
            categoryId: dto.categoryId ?? null, landingPageId: dto.landingPageId ?? null, name: dto.name, slug, sku: dto.sku, description: dto.description, unit: dto.unit,
            searchText: productSearchText({ name: dto.name, slug, sku: dto.sku, unit: dto.unit, description: dto.description }),
            price: min ? min.price : BigInt(dto.price), originalPrice: min ? min.originalPrice : dto.originalPrice === undefined ? null : BigInt(dto.originalPrice),
            imageUrl: dto.imageUrl, galleryUrls: uniqueUrls(dto.galleryUrls), videoUrls: uniqueUrls(dto.videoUrls), stockQuantity: stock, isVisible: dto.isVisible ?? true, isFeatured: dto.isFeatured ?? false, isCombo,
            options: optionsJson(opts.options),
            quantityDiscounts: normalizeQuantityDiscounts(dto.quantityDiscounts ?? []) as unknown as Prisma.InputJsonValue,
          },
        });
        if (isCombo && dto.comboItems?.length) await tx.productComboItem.createMany({ data: comboRows(p.id, dto.comboItems) });
        if (opts.variants.length) await syncVariants(tx, p.id, opts.variants);
        // Tồn đầu kỳ cũng ghi vào sổ cái để lịch sử tồn kho luôn đầy đủ.
        if (stock > 0) {
          await tx.stockMovement.create({ data: { productId: p.id, delta: stock, reason: StockMovementReasonCode.ADMIN_ADJUSTMENT, note: 'Tồn đầu kỳ' } });
        }
        return tx.product.findUniqueOrThrow({ where: { id: p.id }, include: PRODUCT_INCLUDE });
      });
      return toAdminProductView(created);
    } catch (e) {
      if (isUnique(e)) throw AppException.conflict(uniqueMessage(e));
      throw e;
    }
  }

  override async update(id: string, dto: UpdateProductDto) {
    const current = await this.findOrThrow(id);
    if (dto.categoryId) await this.assertCategory(dto.categoryId);
    if (dto.landingPageId) await this.assertLandingPage(dto.landingPageId);
    // Kiểm tra giá gốc theo giá mới (hoặc giá hiện có nếu không đổi).
    // originalPrice: null nghĩa là bỏ giá gốc (hết giảm giá); undefined là giữ nguyên.
    assertPrices(dto.price ?? current.price, dto.originalPrice === undefined ? current.originalPrice : dto.originalPrice);
    const isCombo = dto.isCombo ?? current.isCombo;
    // Không gửi comboItems thì giữ danh sách cũ (vẫn phải hợp lệ nếu vừa bật combo).
    const items = dto.comboItems ?? (isCombo ? (current.comboItems ?? []).map((i) => ({ productId: i.productId, quantity: i.quantity })) : undefined);
    await this.assertCombo(id, isCombo, items);
    if (isCombo && !current.isCombo && (await this.prisma.productComboItem.count({ where: { productId: id } }))) {
      throw comboError('sản phẩm này đang là món trong combo khác nên không thể thành combo');
    }
    // Nhóm lựa chọn và tổ hợp đi cùng nhau: gửi một thì phải gửi cả hai. Không gửi thì giữ nguyên (vẫn phải hợp lệ với combo).
    if ((dto.options === undefined) !== (dto.variants === undefined)) {
      throw AppException.validation([{ field: dto.options === undefined ? 'options' : 'variants', messages: ['gửi nhóm lựa chọn cùng danh sách tổ hợp'] }]);
    }
    const opts = dto.options !== undefined
      ? normalizeVariants(dto.options, dto.variants!, isCombo)
      : (isCombo && (current.variants ?? []).length ? normalizeVariants(readOptions(current.options), [], true) : null);
    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        if (!isCombo || dto.comboItems) await tx.productComboItem.deleteMany({ where: { comboId: id } });
        if (isCombo && dto.comboItems) await tx.productComboItem.createMany({ data: comboRows(id, dto.comboItems) });
        // Có tổ hợp: giá sản phẩm luôn là giá tổ hợp rẻ nhất, bỏ qua price/originalPrice gửi lên.
        const min = opts ? await syncVariants(tx, id, opts.variants) : cheapest(current.variants ?? []);
        return tx.product.update({
        where: { id },
        data: {
          categoryId: dto.categoryId, landingPageId: dto.landingPageId, name: dto.name, slug: dto.slug, sku: dto.sku, description: dto.description, unit: dto.unit,
          searchText: productSearchText({
            name: dto.name ?? current.name, slug: dto.slug ?? current.slug,
            sku: dto.sku === undefined ? current.sku : dto.sku, unit: dto.unit === undefined ? current.unit : dto.unit,
            description: dto.description === undefined ? current.description : dto.description,
          }),
          price: min ? min.price : dto.price === undefined ? undefined : BigInt(dto.price),
          originalPrice: min ? min.originalPrice : dto.originalPrice === undefined ? undefined : dto.originalPrice === null ? null : BigInt(dto.originalPrice),
          imageUrl: dto.imageUrl, galleryUrls: dto.galleryUrls && uniqueUrls(dto.galleryUrls), videoUrls: dto.videoUrls && uniqueUrls(dto.videoUrls), isVisible: dto.isVisible, isFeatured: dto.isFeatured, isCombo: dto.isCombo,
          options: opts ? optionsJson(opts.options) : undefined,
          quantityDiscounts: dto.quantityDiscounts && (normalizeQuantityDiscounts(dto.quantityDiscounts) as unknown as Prisma.InputJsonValue),
        },
        include: PRODUCT_INCLUDE,
        });
      });
      return toAdminProductView(updated);
    } catch (e) {
      if (isUnique(e)) throw AppException.conflict(uniqueMessage(e));
      throw e;
    }
  }
}

/** Khách xem hàng: chỉ sản phẩm đang hiển thị, chưa xóa, thuộc danh mục đang bật. */
@Injectable()
export class PublicProductsService extends PrismaCrudService<ProductWithCategory> {
  /**
   * Đang bán: hiện; không thuộc danh mục nào hoặc thuộc danh mục đang bật chưa xóa; không thuộc landing page nào hoặc
   * landing page của nó đang bật (tắt landing page thì set quà tạo từ đó ẩn theo). Dùng chung cho xem hàng, giữ hàng khi đặt, sitemap.
   */
  static readonly VISIBLE = {
    isVisible: true,
    AND: [
      { OR: [{ categoryId: null }, { category: { isActive: true, deletedAt: null } }] },
      { OR: [{ landingPageId: null }, { landingPage: { isPublished: true } }] },
    ],
  } satisfies Prisma.ProductWhereInput;

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {
    super(prisma.product, {
      label: 'Sản phẩm',
      sortableFields: ['createdAt', 'name', 'price'],
      filterableFields: { categoryId: 'uuid', price: 'bigint', isFeatured: 'boolean', isCombo: 'boolean' }, // isFeatured: khối Sản phẩm nổi bật; isCombo: khối Set quà & combo
      foldedSearchField: 'searchText',
      softDeleteField: 'deletedAt',
      baseWhere: PublicProductsService.VISIBLE,
      include: PRODUCT_INCLUDE,
    });
  }

  protected override toResponse(p: ProductWithCategory) {
    return toPublicProductView(p);
  }

  async findBySlug(slug: string) {
    const p = await this.prisma.product.findFirst({
      where: { slug: slug.toLowerCase(), deletedAt: null, ...PublicProductsService.VISIBLE },
      include: PRODUCT_INCLUDE,
    });
    if (!p) throw AppException.notFound('Sản phẩm không tồn tại');
    return toPublicProductView(p);
  }

  async listCategories() {
    const rows = await this.prisma.category.findMany({ where: { isActive: true, deletedAt: null }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }] });
    return rows.map((c) => ({ id: c.id, name: c.name, slug: c.slug, imageUrl: c.imageUrl }));
  }
}
