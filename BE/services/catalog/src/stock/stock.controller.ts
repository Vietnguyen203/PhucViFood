import { Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { ParamTypes, ValidBody } from '@phucvi/shared-library/api';
import { CurrentUser, Roles, type AuthUser } from '@phucvi/shared-library/auth';
import { AdjustStockDto } from './dto';
import { MovementsService, StockService } from './stock.service';

/** Admin điều chỉnh tồn kho và xem sổ cái của sản phẩm. */
@Roles('ADMIN')
@Controller('products')
export class StockAdminController {
  constructor(
    @Inject(StockService) private readonly stock: StockService,
    @Inject(MovementsService) private readonly movements: MovementsService,
  ) {}

  @Post(':id/stock-adjustments') @HttpCode(201) @ParamTypes(Object, String, Object)
  adjust(@CurrentUser() admin: AuthUser, @Param('id') id: string, @ValidBody(AdjustStockDto) dto: AdjustStockDto) {
    return this.stock.adjust(id, admin.id, dto);
  }

  @Get(':id/stock-movements') @ParamTypes(String, Object)
  list(@Param('id') id: string, @Query() query: Record<string, unknown>) {
    return this.movements.list(query, { productId: id });
  }
}
