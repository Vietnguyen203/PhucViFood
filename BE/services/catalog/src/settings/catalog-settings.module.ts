import { Controller, Get, Global, Inject, Injectable, Module, Param, Patch } from '@nestjs/common';
import { AppException, ParamTypes, ValidBody } from '@phucvi/shared-library/api';
import { Public, Roles } from '@phucvi/shared-library/auth';
import { IsDefined } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';

/** Khóa lưu trong bảng site_contents (value là true/false). */
export const STOCK_TRACKING_KEY = 'settings.stock_tracking_enabled';

/** Cấu hình catalog admin sửa được, cùng dạng với order-settings để trang Cấu hình bán hàng hiển thị chung. */
const EDITABLE: Record<string, { kind: 'bool'; description: string }> = {
  [STOCK_TRACKING_KEY]: { kind: 'bool', description: 'Quản lý tồn kho: kiểm tra và trừ kho khi đặt hàng' },
};

/**
 * Công tắc quản lý tồn kho. Chưa cấu hình = TẮT: khách đặt được mọi sản phẩm đang bán, không kiểm tra và không trừ tồn kho.
 * Bật lại thì đơn mới mới bị kiểm tra và trừ kho; đơn đặt lúc tắt không giữ hàng nên hủy cũng không cộng lại.
 */
@Injectable()
export class CatalogSettingsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async stockTrackingEnabled(): Promise<boolean> {
    const row = await this.prisma.siteContent.findUnique({ where: { key: STOCK_TRACKING_KEY } });
    return row?.value === true;
  }

  async listEditable() {
    const rows = await this.prisma.siteContent.findMany({ where: { key: { in: Object.keys(EDITABLE) } } });
    const byKey = new Map(rows.map((r) => [r.key, r]));
    return Object.entries(EDITABLE).map(([key, rule]) => {
      const row = byKey.get(key);
      return { key, kind: rule.kind, value: row?.value ?? null, description: rule.description, updatedBy: null, updatedAt: row?.updatedAt ?? null };
    });
  }

  async update(key: string, value: unknown) {
    const rule = EDITABLE[key];
    if (!rule) throw AppException.notFound(`Không có cấu hình "${key}"; các khóa hợp lệ: ${Object.keys(EDITABLE).join(', ')}`);
    if (typeof value !== 'boolean') throw AppException.validation([{ field: 'value', messages: ['value là true hoặc false'] }]);
    const row = await this.prisma.siteContent.upsert({ where: { key }, create: { key, value }, update: { value } });
    return { key, kind: rule.kind, value: row.value, description: rule.description, updatedBy: null, updatedAt: row.updatedAt };
  }
}

export class UpdateCatalogSettingDto {
  @IsDefined()
  value!: boolean;
}

/** Admin xem và sửa cấu hình catalog (hiện chỉ có công tắc quản lý tồn kho). */
@Roles('ADMIN')
@Controller('catalog-settings')
class CatalogSettingsController {
  constructor(@Inject(CatalogSettingsService) private readonly settings: CatalogSettingsService) {}

  @Get()
  list() {
    return this.settings.listEditable();
  }

  @Patch(':key') @ParamTypes(String, Object)
  update(@Param('key') key: string, @ValidBody(UpdateCatalogSettingDto) dto: UpdateCatalogSettingDto) {
    return this.settings.update(key, dto.value);
  }
}

/** Giao diện cửa hàng cần biết có đang quản lý tồn kho không (tắt thì không hiện Còn/Hết hàng, không chặn mua). */
@Public()
@Controller('public/catalog-settings')
class PublicCatalogSettingsController {
  constructor(@Inject(CatalogSettingsService) private readonly settings: CatalogSettingsService) {}

  @Get()
  async get() {
    return { stockTrackingEnabled: await this.settings.stockTrackingEnabled() };
  }
}

@Global()
@Module({ controllers: [CatalogSettingsController, PublicCatalogSettingsController], providers: [CatalogSettingsService], exports: [CatalogSettingsService] })
export class CatalogSettingsModule {}
