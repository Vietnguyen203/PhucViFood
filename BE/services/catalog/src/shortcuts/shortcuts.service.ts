import { Inject, Injectable } from '@nestjs/common';
import { ShortcutDeviceCodec, type ShortcutDeviceCode } from '@phucvi/shared-library/contracts';
import { PrismaCrudService } from '@phucvi/shared-library/crud';
import type { Shortcut } from '../../generated/client';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateShortcutDto, UpdateShortcutDto } from './dto';

export const SHORTCUTS_SERVICE = Symbol('SHORTCUTS_SERVICE');

export const toShortcutView = (c: Shortcut) => ({
  id: c.id, title: c.title, imageUrl: c.imageUrl, linkUrl: c.linkUrl, device: ShortcutDeviceCodec.toName(c.device as ShortcutDeviceCode),
  sortOrder: c.sortOrder, isActive: c.isActive, createdAt: c.createdAt,
});

/** Admin quản lý các ô tròn lối tắt ở trang chủ. Xóa là xóa hẳn. */
@Injectable()
export class ShortcutsService extends PrismaCrudService<Shortcut, CreateShortcutDto, UpdateShortcutDto> {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {
    super(prisma.shortcut, {
      label: 'ô lối tắt',
      sortableFields: ['sortOrder', 'createdAt', 'title'],
      defaultSort: 'sortOrder',
      filterableFields: { isActive: 'boolean', device: { codec: ShortcutDeviceCodec } },
      searchableFields: ['title'],
    });
  }

  protected override toResponse(c: Shortcut) {
    return toShortcutView(c);
  }

  override async create(dto: CreateShortcutDto) {
    return toShortcutView(await this.prisma.shortcut.create({
      data: {
        title: dto.title, imageUrl: dto.imageUrl, linkUrl: dto.linkUrl || null, device: ShortcutDeviceCodec.toCode(dto.device ?? 'DESKTOP'),
        sortOrder: dto.sortOrder ?? 0, isActive: dto.isActive ?? true,
      },
    }));
  }

  override async update(id: string, dto: UpdateShortcutDto) {
    await this.findOrThrow(id);
    return toShortcutView(await this.prisma.shortcut.update({
      where: { id },
      data: {
        title: dto.title, imageUrl: dto.imageUrl, linkUrl: dto.linkUrl === undefined ? undefined : dto.linkUrl || null,
        device: dto.device ? ShortcutDeviceCodec.toCode(dto.device) : undefined, sortOrder: dto.sortOrder, isActive: dto.isActive,
      },
    }));
  }

  /**
   * Khách thấy: ô đang bật của bộ máy tính hoặc điện thoại, theo thứ tự rồi ngày tạo, tối đa 10 ô.
   * Điện thoại chưa có ô nào đang bật thì dùng bộ máy tính (trang chủ không trống hàng ô khi admin chưa làm bộ riêng).
   */
  async listPublic(device: 'DESKTOP' | 'MOBILE' = 'DESKTOP') {
    const find = (d: 'DESKTOP' | 'MOBILE') => this.prisma.shortcut.findMany({
      where: { isActive: true, device: ShortcutDeviceCodec.toCode(d) }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }], take: 10,
    });
    let rows = await find(device);
    if (rows.length === 0 && device === 'MOBILE') rows = await find('DESKTOP');
    return rows.map((c) => ({ id: c.id, title: c.title, imageUrl: c.imageUrl, linkUrl: c.linkUrl }));
  }
}
