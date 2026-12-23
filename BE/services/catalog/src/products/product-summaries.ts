import { Controller, Get, Inject, Injectable, Query } from '@nestjs/common';
import { AppException, ParamTypes } from '@phucvi/shared-library/api';
import { Roles } from '@phucvi/shared-library/auth';
import { isUuid } from '@phucvi/shared-library/utils';
import { PrismaService } from '../prisma/prisma.service';

/** Số mã tối đa mỗi lần hỏi (danh sách dài hơn thì bên gọi chia lô). */
export const MAX_SUMMARY_IDS = 100;

/** ACTIVE: đang bán; HIDDEN: admin ẩn hoặc danh mục đang tắt; DELETED: đã xóa (đơn cũ vẫn tham chiếu). */
export type ProductAvailability = 'ACTIVE' | 'HIDDEN' | 'DELETED';

/** Đọc ?ids=a,b,c: bỏ trùng, kiểm tra UUID và số lượng. */
export function parseSummaryIds(raw: unknown): string[] {
  const ids = [...new Set(String(raw ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean))];
  if (ids.length === 0) throw AppException.validation([{ field: 'ids', messages: ['ids là danh sách mã sản phẩm, cách nhau bằng dấu phẩy'] }]);
  if (ids.length > MAX_SUMMARY_IDS) throw AppException.validation([{ field: 'ids', messages: [`tối đa ${MAX_SUMMARY_IDS} mã mỗi lần`] }]);
  const bad = ids.find((id) => !isUuid(id));
  if (bad) throw AppException.validation([{ field: 'ids', messages: [`mã không hợp lệ: ${bad.slice(0, 40)}`] }]);
  return ids;
}

export function availabilityOf(p: {
  isVisible: boolean; deletedAt: Date | null; category: { isActive: boolean; deletedAt: Date | null } | null; landingPage?: { isPublished: boolean } | null;
}): ProductAvailability {
  if (p.deletedAt) return 'DELETED';
  if (!p.isVisible || (p.category && (!p.category.isActive || p.category.deletedAt)) || (p.landingPage && !p.landingPage.isPublished)) return 'HIDDEN';
  return 'ACTIVE';
}

@Injectable()
export class ProductSummariesService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /**
   * Tên và trạng thái của các sản phẩm theo mã, gồm cả sản phẩm đã ẩn hoặc đã xóa (thống kê cũ vẫn nhắc tới).
   * Mã không tồn tại thì không có trong kết quả. Không trả giá hay tồn kho.
   */
  async byIds(raw: unknown) {
    const ids = parseSummaryIds(raw);
    const rows = await this.prisma.product.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true, slug: true, imageUrl: true, isVisible: true, deletedAt: true, category: { select: { isActive: true, deletedAt: true } }, landingPage: { select: { isPublished: true } } },
    });
    return rows.map((p) => ({ id: p.id, name: p.name, slug: p.slug, imageUrl: p.imageUrl, availability: availabilityOf(p) }));
  }
}

/** Admin và CTV tra tên sản phẩm theo mã (vd thống kê tương tác của CTV chỉ lưu mã sản phẩm). */
@Roles('ADMIN', 'AFFILIATE', 'TEAM')
@Controller('product-summaries')
export class ProductSummariesController {
  constructor(@Inject(ProductSummariesService) private readonly summaries: ProductSummariesService) {}

  @Get() @ParamTypes(Object)
  list(@Query('ids') ids: unknown) {
    return this.summaries.byIds(ids);
  }
}
