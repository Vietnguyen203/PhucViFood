// Prisma client và NestJS module của database chung. Module nào cũng import từ đây (không import thẳng generated/).
export * from '../generated/client';
export { PrismaService } from './prisma.service';
export { DatabaseModule } from './database.module';
