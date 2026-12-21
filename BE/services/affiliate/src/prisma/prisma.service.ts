import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '../../generated/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Prisma');

  /**
   * Kết nối sớm để request đầu tiên nhanh. Database lỗi lúc khởi động (vd Neon hết hạn mức, mất mạng) thì chỉ cảnh báo
   * và chạy tiếp: Prisma tự kết nối ở truy vấn sau, nên app không chết (hosting không phải mở lại liên tục) và tự chạy lại
   * khi database có lại mà không cần Restart. Trong lúc database lỗi, các API cần dữ liệu trả lỗi như bình thường.
   */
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
