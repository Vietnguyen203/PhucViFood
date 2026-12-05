import { Controller, Get, Inject, Injectable, Module, Put } from '@nestjs/common';
import { ValidBody } from '@phucvi/shared-library/api';
import { Public, Roles } from '@phucvi/shared-library/auth';
import { PrismaService } from '../prisma/prisma.service';
import { BrandStoryDto, SideRailsDto, type BrandStory, type SideRail, type SideRailDto, type SideRails } from './dto';

export const BRAND_STORY_KEY = 'home.brand_story';
export const SIDE_RAILS_KEY = 'home.side_rails';

/** Chuẩn hóa trước khi lưu: trường bỏ trống lưu null để giao diện xử lý một kiểu. */
export function toBrandStory(dto: BrandStoryDto): BrandStory {
  return {
    isVisible: dto.isVisible, eyebrow: dto.eyebrow ?? null, title: dto.title, body: dto.body,
    imageUrl: dto.imageUrl ?? null, ctaLabel: dto.ctaLabel ?? null, ctaUrl: dto.ctaUrl ?? null,
  };
}

const toSideRail = (d: SideRailDto): SideRail => ({
  isVisible: d.isVisible, title: d.title, body: d.body ?? null, imageUrl: d.imageUrl ?? null,
  ctaLabel: d.ctaLabel ?? null, ctaUrl: d.ctaUrl ?? null, links: (d.links ?? []).map((l) => ({ label: l.label, url: l.url })),
});
export const toSideRails = (dto: SideRailsDto): SideRails => ({ left: toSideRail(dto.left), right: toSideRail(dto.right) });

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

  /** Nội dung hai dải dọc admin đã lưu; null nếu chưa lưu (giao diện dùng nội dung mặc định). */
  async sideRails(): Promise<{ value: SideRails; updatedAt: Date } | null> {
    const row = await this.prisma.siteContent.findUnique({ where: { key: SIDE_RAILS_KEY } });
    return row ? { value: row.value as unknown as SideRails, updatedAt: row.updatedAt } : null;
  }

  async saveSideRails(dto: SideRailsDto) {
    const value = toSideRails(dto);
    const row = await this.prisma.siteContent.upsert({ where: { key: SIDE_RAILS_KEY }, create: { key: SIDE_RAILS_KEY, value: value as object }, update: { value: value as object } });
    return { value: row.value as unknown as SideRails, updatedAt: row.updatedAt };
  }
}

/** Khách xem nội dung trang chủ admin sửa được (câu chuyện thương hiệu, hai dải dọc). Chưa lưu thì configured:false. */
@Public()
@Controller('public/site-contents')
class PublicSiteContentsController {
  constructor(@Inject(SiteContentsService) private readonly contents: SiteContentsService) {}

  @Get('brand-story')
  async brandStory() {
    const s = await this.contents.brandStory();
    return s ? { ...s.value, configured: true } : { configured: false };
  }

  @Get('side-rails')
  async sideRails() {
    const s = await this.contents.sideRails();
    return s ? { ...s.value, configured: true } : { configured: false };
  }
}

/** Admin sửa câu chuyện thương hiệu và hai dải dọc. */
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

  @Get('side-rails')
  sideRails() {
    return this.contents.sideRails();
  }

  @Put('side-rails')
  saveSideRails(@ValidBody(SideRailsDto) dto: SideRailsDto) {
    return this.contents.saveSideRails(dto);
  }
}

@Module({ controllers: [PublicSiteContentsController, SiteContentsAdminController], providers: [SiteContentsService] })
export class SiteContentsModule {}
