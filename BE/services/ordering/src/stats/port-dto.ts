// DTO của các yêu cầu gửi tới cổng ordering (OrdersPort, xem orders.port.ts).
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsString, IsUUID, Matches, MaxLength, ValidateNested } from 'class-validator';

export class OrderStatsRequestDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @IsUUID('all', { each: true })
  customerIds!: string[];
}

export class OrderExistenceRequestDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @IsUUID('all', { each: true })
  orderIds!: string[];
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
