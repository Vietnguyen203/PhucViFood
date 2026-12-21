import { Global, Inject, Injectable, Module } from '@nestjs/common';
import { STOCK_PORT, validated, type StockPort } from '@phucvi/shared-library/ports';
import { ReleaseStockDto, ReserveStockDto } from './dto';
import { StockModule } from './stock.module';
import { StockService } from './stock.service';

/** Cổng tồn kho cho ordering (thay API /internal/stock trước đây). */
@Injectable()
export class StockPortImpl implements StockPort {
  constructor(@Inject(StockService) private readonly stock: StockService) {}

  /** Giữ hàng cho một đơn: trừ tồn, trả snapshot sản phẩm. Gọi lại cùng orderId thì trả bản phát lại, không trừ thêm. */
  async reserve(body: unknown) {
    return this.stock.reserve(await validated(ReserveStockDto, body));
  }

  /** Trả hàng (đơn hủy, hoặc bồi hoàn khi tạo đơn thất bại). Idempotent. */
  async release(body: unknown) {
    return this.stock.release(await validated(ReleaseStockDto, body));
  }
}

@Global()
@Module({ imports: [StockModule], providers: [StockPortImpl, { provide: STOCK_PORT, useExisting: StockPortImpl }], exports: [STOCK_PORT] })
export class StockPortModule {}
