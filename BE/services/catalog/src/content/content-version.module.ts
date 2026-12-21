import { createHash } from 'node:crypto';
import { Controller, Get, Inject, Injectable, Module } from '@nestjs/common';
import { Public } from '@phucvi/shared-library/auth';
import { PrismaService } from '../prisma/prisma.service';

/** Bảng nội dung khách thấy ở cửa hàng: đổi gì (thêm, sửa, xóa) thì phiên bản đổi. */
const TABLES = ['products', 'categories', 'banners', 'shortcuts', 'videos', 'creators', 'articles', 'landing_pages', 'site_contents'] as const;
/** Nhiều khách cùng hỏi: dùng lại kết quả trong chừng này (ms) để không truy vấn database liên tục. */
const CACHE_MS = 2_000;

/**
 * "Phiên bản" nội dung cửa hàng: chuỗi ngắn đổi mỗi khi có bài viết, sản phẩm, banner... mới, sửa hoặc xóa
 * (dựa trên thời điểm sửa gần nhất và số dòng của từng bảng). Giao diện hỏi vài giây một lần, thấy đổi mới tải lại dữ liệu,
 * nên nội dung mới hiện gần như ngay mà không phải F5 hay tải lại cả trang liên tục.
 */
@Injectable()
export class ContentVersionService {
  private cached: { at: number; version: string } | null = null;
  private pending: Promise<string> | null = null;

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async version(): Promise<string> {
    if (this.cached && Date.now() - this.cached.at < CACHE_MS) return this.cached.version;
    this.pending ??= this.compute().finally(() => { this.pending = null; });
    return this.pending;
  }

  private async compute(): Promise<string> {
    const parts = TABLES.map((t) => `(SELECT CONCAT(COALESCE(CAST(MAX(updated_at) AS CHAR), '-'), '#', COUNT(*)) FROM \`${t}\`)`).join(`, '|', `);
    const rows = await this.prisma.$queryRawUnsafe<Array<{ v: string }>>(`SELECT CONCAT(${parts}) AS v`);
    const version = createHash('sha1').update(rows[0]?.v ?? '').digest('hex').slice(0, 16);
    this.cached = { at: Date.now(), version };
    return version;
  }
}

@Public()
@Controller('public/content-version')
class ContentVersionController {
  constructor(@Inject(ContentVersionService) private readonly content: ContentVersionService) {}

  @Get()
  async get() {
    return { version: await this.content.version() };
  }
}

@Module({ controllers: [ContentVersionController], providers: [ContentVersionService] })
export class ContentVersionModule {}
