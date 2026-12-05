import { Controller, Get, Inject, Injectable, Module, Put } from '@nestjs/common';
import { ValidBody } from '@phucvi/shared-library/api';
import { Public, Roles } from '@phucvi/shared-library/auth';
import { PrismaService } from '../prisma/prisma.service';
import { BrandStoryDto, type BrandStory } from './dto';

export const BRAND_STORY_KEY = 'home.brand_story';

/** Chuẩn hóa trước khi lưu: trường bỏ trống lưu null để giao diện xử lý một kiểu. */
export function toBrandStory(dto: BrandStoryDto): BrandStory {
  return {
    isVisible: dto.isVisible, eyebrow: dto.eyebrow ?? null, title: dto.title, body: dto.body,
    imageUrl: dto.imageUrl ?? null, ctaLabel: dto.ctaLabel ?? null, ctaUrl: dto.ctaUrl ?? null,
  };
}

@Injectable()
export class SiteContentsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** Câu chuyện thương hiệu admin đã lưu; null nếu chưa lưu lần nào (giao diện dùng nội dung mặc định). */
  async brandStory(): Promise<{ value: BrandStory; updatedAt: Date } | null> {
    const row = await this.prisma.siteContent.findUnique({ where: { key: BRAND_STORY_KEY } });
    return row ? { value: row.value as BrandStory, updatedAt: row.updatedAt } : null;
  }

  async saveBrandStory(dto: BrandStoryDto) {
    const value = toBrandStory(dto);
    const row = await this.prisma.siteContent.upsert({ where: { key: BRAND_STORY_KEY }, create: { key: BRAND_STORY_KEY, value }, update: { value } });
    return { value: row.value as BrandStory, updatedAt: row.updatedAt };
  }
}

/** Khách xem câu chuyện thương hiệu ở trang chủ. Chưa lưu hoặc đang tắt thì trả null. */
@Public()
@Controller('public/site-contents')
class PublicSiteContentsController {
  constructor(@Inject(SiteContentsService) private readonly contents: SiteContentsService) {}

  @Get('brand-story')
  async brandStory() {
    const s = await this.contents.brandStory();
    return s ? { ...s.value, configured: true } : { configured: false };
  }
}

/** Admin sửa câu chuyện thương hiệu. */
@Roles('ADMIN')
@Controller('site-contents')
class SiteContentsAdminController {
  constructor(@Inject(SiteContentsService) private readonly contents: SiteContentsService) {}

  @Get('brand-story')
  brandStory() {
    return this.contents.brandStory();
  }

  @Put('brand-story')
  save(@ValidBody(BrandStoryDto) dto: BrandStoryDto) {
    return this.contents.saveBrandStory(dto);
  }
}

@Module({ controllers: [PublicSiteContentsController, SiteContentsAdminController], providers: [SiteContentsService] })
export class SiteContentsModule {}
