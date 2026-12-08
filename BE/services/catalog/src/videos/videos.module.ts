import { Controller, Get, Inject, Module, ParseUUIDPipe, Query } from '@nestjs/common';
import { Public, Roles } from '@phucvi/shared-library/auth';
import { createCrudController } from '@phucvi/shared-library/crud';
import { CreateVideoDto, UpdateVideoDto } from './dto';
import { VIDEOS_SERVICE, VideosService } from './videos.service';

/** Khách xem video (không cần đăng nhập): trang chủ, hoặc ?productId= cho mục video ở trang chi tiết sản phẩm. */
@Public()
@Controller('public/videos')
class PublicVideosController {
  constructor(@Inject(VideosService) private readonly videos: VideosService) {}

  @Get()
  list(@Query('productId', new ParseUUIDPipe({ optional: true })) productId?: string) {
    return this.videos.listPublic(productId);
  }
}

// ADMIN: CRUD video.
const VideosAdminCrud = createCrudController({
  path: 'videos', service: VIDEOS_SERVICE, createDto: CreateVideoDto, updateDto: UpdateVideoDto, decorators: [Roles('ADMIN')],
});

@Module({
  controllers: [PublicVideosController, VideosAdminCrud as never],
  providers: [VideosService, { provide: VIDEOS_SERVICE, useExisting: VideosService }],
})
export class VideosModule {}
