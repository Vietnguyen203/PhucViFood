import { Controller, Get, Inject, Module, Query } from '@nestjs/common';
import { ParamTypes } from '@phucvi/shared-library/api';
import { Public, Roles } from '@phucvi/shared-library/auth';
import { createCrudController } from '@phucvi/shared-library/crud';
import { CreateShortcutDto, UpdateShortcutDto } from './dto';
import { SHORTCUTS_SERVICE, ShortcutsService } from './shortcuts.service';

/** Khách xem các ô tròn lối tắt ở trang chủ (không cần đăng nhập). */
@Public()
@Controller('public/shortcuts')
class PublicShortcutsController {
  constructor(@Inject(ShortcutsService) private readonly shortcuts: ShortcutsService) {}

  /** ?device=MOBILE: bộ cho điện thoại; bỏ trống hoặc giá trị khác: bộ máy tính. */
  @Get() @ParamTypes(String)
  list(@Query('device') device: string | undefined) {
    return this.shortcuts.listPublic(String(device ?? '').toUpperCase() === 'MOBILE' ? 'MOBILE' : 'DESKTOP');
  }
}

// ADMIN: CRUD ô lối tắt.
const ShortcutsAdminCrud = createCrudController({
  path: 'shortcuts', service: SHORTCUTS_SERVICE, createDto: CreateShortcutDto, updateDto: UpdateShortcutDto, decorators: [Roles('ADMIN')],
});

@Module({
  controllers: [PublicShortcutsController, ShortcutsAdminCrud as never],
  providers: [ShortcutsService, { provide: SHORTCUTS_SERVICE, useExisting: ShortcutsService }],
})
export class ShortcutsModule {}
