import { stringList } from '../common/json';
import { Inject, Injectable } from '@nestjs/common';
import { AppException } from '@phucvi/shared-library/api';
import { PrismaCrudService } from '@phucvi/shared-library/crud';
import type { Video } from '../../generated/client';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateVideoDto, UpdateVideoDto } from './dto';

export const VIDEOS_SERVICE = Symbol('VIDEOS_SERVICE');

/** Số video tối đa ở trang chủ và ở mỗi trang sản phẩm. */
export const HOME_VIDEO_LIMIT = 12;
export const PRODUCT_VIDEO_LIMIT = 8;

export const toVideoView = (v: Video) => ({
  id: v.id, title: v.title, videoUrl: v.videoUrl, thumbnailUrl: v.thumbnailUrl, sortOrder: v.sortOrder, isActive: v.isActive,
  productIds: stringList(v.productIds), showOnHome: v.showOnHome, createdAt: v.createdAt,
});

const toPublic = (v: Video) => ({ id: v.id, title: v.title, videoUrl: v.videoUrl, thumbnailUrl: v.thumbnailUrl });

/** Bỏ trùng, giữ thứ tự admin chọn. */
export const uniqueIds = (ids: string[] | undefined) => (ids === undefined ? undefined : [...new Set(ids)]);

/** Admin quản lý video (trang chủ và video về từng sản phẩm). Xóa là xóa hẳn. */
@Injectable()
export class VideosService extends PrismaCrudService<Video, CreateVideoDto, UpdateVideoDto> {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {
    super(prisma.video, {
      label: 'video',
      sortableFields: ['sortOrder', 'createdAt', 'title'],
      defaultSort: 'sortOrder',
      filterableFields: { isActive: 'boolean' },
      searchableFields: ['title'],
    });
  }

  protected override toResponse(v: Video) {
    return toVideoView(v);
  }

  /** Sản phẩm gắn vào phải còn tồn tại (cùng database nên kiểm được ngay). */
  private async assertProducts(ids: string[] | undefined): Promise<void> {
    if (!ids?.length) return;
    const found = await this.prisma.product.count({ where: { id: { in: ids }, deletedAt: null } });
    if (found !== ids.length) throw AppException.validation([{ field: 'productIds', messages: ['có sản phẩm không tồn tại hoặc đã bị xóa'] }]);
  }

  override async create(dto: CreateVideoDto) {
    const productIds = uniqueIds(dto.productIds) ?? [];
    await this.assertProducts(productIds);
    return toVideoView(await this.prisma.video.create({
      data: {
        title: dto.title, videoUrl: dto.videoUrl, thumbnailUrl: dto.thumbnailUrl || null, sortOrder: dto.sortOrder ?? 0, isActive: dto.isActive ?? true,
        productIds, showOnHome: dto.showOnHome ?? true,
      },
    }));
  }

  override async update(id: string, dto: UpdateVideoDto) {
    await this.findOrThrow(id);
    const productIds = uniqueIds(dto.productIds);
    await this.assertProducts(productIds);
    return toVideoView(await this.prisma.video.update({
      where: { id },
      data: {
        title: dto.title, videoUrl: dto.videoUrl, thumbnailUrl: dto.thumbnailUrl === undefined ? undefined : dto.thumbnailUrl || null, sortOrder: dto.sortOrder, isActive: dto.isActive,
        productIds, showOnHome: dto.showOnHome,
      },
    }));
  }

  /**
   * Khách thấy: video đang bật, theo thứ tự rồi ngày tạo.
   * Có productId: video gắn với sản phẩm đó (trang chi tiết). Không có: video bật "hiện ở trang chủ".
   */
  async listPublic(productId?: string) {
    const rows = await this.prisma.video.findMany({
      where: productId ? { isActive: true, productIds: { array_contains: [productId] } } : { isActive: true, showOnHome: true },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      take: productId ? PRODUCT_VIDEO_LIMIT : HOME_VIDEO_LIMIT,
    });
    return rows.map(toPublic);
  }
}
