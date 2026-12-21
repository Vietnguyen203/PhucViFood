import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '../generated/client';

/**
 * Một PrismaClient (một connection pool) dùng chung cho cả app monolith.
 * Database lỗi lúc khởi động thì chỉ cảnh báo và chạy tiếp: Prisma tự kết nối lại ở truy vấn sau.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Prisma');

  async onModuleInit(): Promise<void> {
    try {
      await this.$connect();
    } catch (e) {
      const message = (e instanceof Error ? e.message : String(e)).split('\n').map((l) => l.trim()).filter(Boolean).pop() ?? '';
      this.logger.warn(`Chưa kết nối được database, sẽ thử lại ở truy vấn sau: ${message.slice(0, 300)}`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
