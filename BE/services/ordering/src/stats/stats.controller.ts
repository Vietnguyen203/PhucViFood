import { Controller, Get, HttpCode, Inject, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AppException, ParamTypes, ValidBody } from '@phucvi/shared-library/api';
import { InternalKeyGuard, Public } from '@phucvi/shared-library/auth';
import { isUuid } from '@phucvi/shared-library/utils';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsString, IsUUID, Matches, MaxLength, ValidateNested } from 'class-validator';
import { OrderStatusCode } from '@phucvi/shared-library/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { OrderStatsService } from './order-stats.service';

export class OrderStatsRequestDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @IsUUID('all', { each: true })
  customerIds!: string[];
}

/** API nội bộ cho service customer (cần header x-internal-key). */
@Public()
@UseGuards(InternalKeyGuard)
@Controller('internal/customers')
export class CustomerStatsController {
  constructor(@Inject(OrderStatsService) private readonly stats: OrderStatsService) {}

  /** Thống kê đơn hợp lệ theo khách: số đơn, tổng chi, đơn gần nhất. Khách chưa có đơn không có trong kết quả. */
  @Post('order-stats') @HttpCode(200)
  async orderStats(@ValidBody(OrderStatsRequestDto) dto: OrderStatsRequestDto) {
    return { stats: await this.stats.statsFor([...new Set(dto.customerIds)]) };
  }

  @Get(':customerId/orders') @ParamTypes(String, Object)
  async recent(@Param('customerId') customerId: string, @Query('limit') limit?: string) {
    if (!isUuid(customerId)) throw AppException.validation([{ field: 'customerId', messages: ['customerId phải là UUID'] }]);
    const n = limit === undefined ? 10 : Number(limit);
    if (!Number.isInteger(n) || n < 1 || n > 50) throw AppException.validation([{ field: 'limit', messages: ['limit là số nguyên từ 1 đến 50'] }]);
    return this.stats.recentOrders(customerId, n);
  }
}

export class OrderExistenceRequestDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @IsUUID('all', { each: true })
  orderIds!: string[];
}

/** API nội bộ cho service catalog (cần header x-internal-key). */
@Public()
@UseGuards(InternalKeyGuard)
@Controller('internal/orders')
export class InternalOrdersController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /**
   * Trong các mã đơn đã cho, mã nào có đơn thật. Catalog dùng để phát hiện hàng đã giữ cho đơn không bao giờ được tạo
   * (ordering sập giữa lúc giữ hàng và lúc tạo đơn) rồi trả hàng về kho.
   */
  @Post('existence') @HttpCode(200)
  async existence(@ValidBody(OrderExistenceRequestDto) dto: OrderExistenceRequestDto) {
    const rows = await this.prisma.order.findMany({ where: { id: { in: [...new Set(dto.orderIds)] } }, select: { id: true } });
    return { existing: rows.map((r) => r.id) };
  }
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class TeamRevenueItemDto {
  @IsString() @MaxLength(64)
  key!: string;

  @IsUUID()
  affiliateId!: string;

  /** Ngày đầu và ngày cuối của kỳ (YYYY-MM-DD, giờ Việt Nam, gồm cả hai ngày). */
  @Matches(DATE)
  from!: string;

  @Matches(DATE)
  to!: string;
}

export class TeamRevenueRequestDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => TeamRevenueItemDto)
  periods!: TeamRevenueItemDto[];
}

/** API nội bộ cho service affiliate (cần header x-internal-key): doanh thu kỳ của Team Kinh Doanh. */
@Public()
@UseGuards(InternalKeyGuard)
@Controller('internal/affiliates')
export class InternalAffiliateRevenueController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /**
   * Doanh thu từng kỳ: đơn qua team đã HOÀN TẤT (ngày hoàn tất theo giờ Việt Nam nằm trong kỳ), không tính đơn tự mua.
   * Doanh thu = tiền hàng sau giảm giá, không gồm phí ship (cùng cơ sở với hoa hồng CTV). Đơn hủy / hoàn trả không ở trạng thái hoàn tất nên không tính.
   */
  @Post('team-revenue') @HttpCode(200)
  async teamRevenue(@ValidBody(TeamRevenueRequestDto) dto: TeamRevenueRequestDto) {
    const results = await Promise.all(dto.periods.map(async (p) => {
      const start = new Date(`${p.from}T00:00:00+07:00`);
      const end = new Date(new Date(`${p.to}T00:00:00+07:00`).getTime() + 86_400_000);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
        throw AppException.validation([{ field: 'periods', messages: [`Khoảng ngày của kỳ ${p.key} không hợp lệ`] }]);
      }
      const rows = await this.prisma.$queryRawUnsafe<Array<{ orders: bigint; revenue: bigint | null }>>(
        `SELECT count(*) AS orders, sum(subtotal_amount - discount_amount) AS revenue
           FROM ordering.orders
          WHERE affiliate_id = $1::uuid AND status = $2 AND is_self_purchase = false
            AND completed_at >= $3 AND completed_at < $4`,
        p.affiliateId, OrderStatusCode.COMPLETED, start, end,
      );
      return { key: p.key, orders: Number(rows[0]?.orders ?? 0), revenue: Number(rows[0]?.revenue ?? 0) };
    }));
    return { results };
  }
}
