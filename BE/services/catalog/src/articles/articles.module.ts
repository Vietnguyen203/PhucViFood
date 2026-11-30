import { Controller, Get, Inject, Module, Param, Query } from '@nestjs/common';
import { ParamTypes } from '@phucvi/shared-library/api';
import { Public, Roles } from '@phucvi/shared-library/auth';
import { createCrudController } from '@phucvi/shared-library/crud';
import { CreateArticleDto, UpdateArticleDto } from './dto';
import { ARTICLES_SERVICE, ArticlesService } from './articles.service';

/** Khách đọc bài viết (không cần đăng nhập). */
@Public()
@Controller('public/articles')
class PublicArticlesController {
  constructor(@Inject(ArticlesService) private readonly articles: ArticlesService) {}

  @Get() @ParamTypes(String)
  list(@Query('limit') limit?: string) {
    return this.articles.listPublic(limit ? Number(limit) || 50 : 50);
  }

  @Get(':slug') @ParamTypes(String)
  get(@Param('slug') slug: string) {
    return this.articles.getPublic(slug);
  }
}

// ADMIN: CRUD bài viết.
const ArticlesAdminCrud = createCrudController({
  path: 'articles', service: ARTICLES_SERVICE, createDto: CreateArticleDto, updateDto: UpdateArticleDto, decorators: [Roles('ADMIN')],
});

@Module({
  controllers: [PublicArticlesController, ArticlesAdminCrud as never],
  providers: [ArticlesService, { provide: ARTICLES_SERVICE, useExisting: ArticlesService }],
})
export class ArticlesModule {}
