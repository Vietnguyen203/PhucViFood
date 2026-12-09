import { Controller, Get, Inject, Injectable, Module, Param, Put } from '@nestjs/common';
import { AppException, ValidBody } from '@phucvi/shared-library/api';
import { Public, Roles } from '@phucvi/shared-library/auth';
import { PrismaService } from '../prisma/prisma.service';
import { BrandStoryDto, InfoPageDto, INFO_PAGE_SLUGS, isInfoPageSlug, SideRailsDto, type BrandStory, type InfoPage, type InfoPageSlug, type SideRail, type SideRailDto, type SideRails } from './dto';

export const BRAND_STORY_KEY = 'home.brand_story';
export const SIDE_RAILS_KEY = 'home.side_rails';
export const infoPageKey = (slug: InfoPageSlug) => `info.${slug}`;

/** Slug trang thông tin hợp lệ; sai thì 404 (không lưu khóa tùy ý vào bảng nội dung). */
function infoSlug(slug: string): InfoPageSlug {
  if (!isInfoPageSlug(slug)) throw AppException.notFound('Trang không tồn tại');
  return slug;
}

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

  /** Trang thông tin admin đã lưu; null nếu chưa lưu (giao diện dùng nội dung mặc định). */
  async infoPage(slug: InfoPageSlug): Promise<{ value: InfoPage; updatedAt: Date } | null> {
    const row = await this.prisma.siteContent.findUnique({ where: { key: infoPageKey(slug) } });
    return row ? { value: row.value as unknown as InfoPage, updatedAt: row.updatedAt } : null;
  }

  /** Mọi trang thông tin đã lưu, theo slug (trang chưa lưu không có trong kết quả). */
  async infoPages(): Promise<Partial<Record<InfoPageSlug, { value: InfoPage; updatedAt: Date }>>> {
    const rows = await this.prisma.siteContent.findMany({ where: { key: { in: INFO_PAGE_SLUGS.map(infoPageKey) } } });
    return Object.fromEntries(rows.map((r) => [r.key.slice('info.'.length), { value: r.value as unknown as InfoPage, updatedAt: r.updatedAt }]));
  }

  async saveInfoPage(slug: InfoPageSlug, dto: InfoPageDto) {
    const value: InfoPage = { title: dto.title, body: dto.body };
    const key = infoPageKey(slug);
    const row = await this.prisma.siteContent.upsert({ where: { key }, create: { key, value }, update: { value } });
    return { value: row.value as unknown as InfoPage, updatedAt: row.updatedAt };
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

  /** Trang thông tin (Giới thiệu, Liên hệ, chính sách...). */
  @Get('info-pages/:slug')
  async infoPage(@Param('slug') slug: string) {
    const s = await this.contents.infoPage(infoSlug(slug));
    return s ? { ...s.value, configured: true } : { configured: false };
  }
}

/** Admin sửa câu chuyện thương hiệu, hai dải dọc và các trang thông tin. */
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

  @Get('info-pages')
  infoPages() {
    return this.contents.infoPages();
  }

  @Put('info-pages/:slug')
  saveInfoPage(@Param('slug') slug: string, @ValidBody(InfoPageDto) dto: InfoPageDto) {
    return this.contents.saveInfoPage(infoSlug(slug), dto);
  }
}

@Module({ controllers: [PublicSiteContentsController, SiteContentsAdminController], providers: [SiteContentsService] })
export class SiteContentsModule {}
