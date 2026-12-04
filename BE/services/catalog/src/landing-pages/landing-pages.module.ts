import { Controller, Get, Inject, Module, Param } from '@nestjs/common';
import { ParamTypes } from '@phucvi/shared-library/api';
import { Public, Roles } from '@phucvi/shared-library/auth';
import { createCrudController } from '@phucvi/shared-library/crud';
import { CreateLandingPageDto, UpdateLandingPageDto } from './dto';
import { LANDING_PAGES_SERVICE, LandingPagesService } from './landing-pages.service';

/** Khách xem landing page (không cần đăng nhập). */
@Public()
@Controller('public/landing-pages')
class PublicLandingPagesController {
  constructor(@Inject(LandingPagesService) private readonly pages: LandingPagesService) {}

  @Get(':slug') @ParamTypes(String)
  get(@Param('slug') slug: string) {
    return this.pages.getPublic(slug);
  }
}

/** ADMIN xem trước trang (kể cả bản nháp) đúng như khách sẽ thấy. */
@Roles('ADMIN')
@Controller('landing-pages')
class LandingPagePreviewController {
  constructor(@Inject(LandingPagesService) private readonly pages: LandingPagesService) {}

  @Get(':id/preview') @ParamTypes(String)
  preview(@Param('id') id: string) {
    return this.pages.preview(id);
  }
}

// ADMIN: CRUD landing page.
const LandingPagesAdminCrud = createCrudController({
  path: 'landing-pages', service: LANDING_PAGES_SERVICE, createDto: CreateLandingPageDto, updateDto: UpdateLandingPageDto, decorators: [Roles('ADMIN')],
});

@Module({
  controllers: [PublicLandingPagesController, LandingPagePreviewController, LandingPagesAdminCrud as never],
  providers: [LandingPagesService, { provide: LANDING_PAGES_SERVICE, useExisting: LandingPagesService }],
})
export class LandingPagesModule {}
