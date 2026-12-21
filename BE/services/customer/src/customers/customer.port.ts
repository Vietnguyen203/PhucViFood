import { Global, Inject, Injectable, Module } from '@nestjs/common';
import { CUSTOMER_PORT, validated, type CustomerPort } from '@phucvi/shared-library/ports';
import { CustomersModule } from './customers.module';
import { CustomersService } from './customers.service';
import { UpsertCustomerDto } from './dto';

/** Cổng khách hàng cho ordering (thay API /internal/customers trước đây). */
@Injectable()
export class CustomerPortImpl implements CustomerPort {
  constructor(@Inject(CustomersService) private readonly customers: CustomersService) {}

  /** Tìm hoặc tạo khách theo SĐT khi đặt hàng. Trả { id, phone, isNew }. */
  async upsert(body: unknown) {
    return this.customers.upsert(await validated(UpsertCustomerDto, body));
  }

  /** Email và họ tên của khách, để ordering gửi thư báo trạng thái đơn. */
  contact(customerId: string) {
    return this.customers.contact(customerId);
  }
}

@Global()
@Module({ imports: [CustomersModule], providers: [CustomerPortImpl, { provide: CUSTOMER_PORT, useExisting: CustomerPortImpl }], exports: [CUSTOMER_PORT] })
export class CustomerPortModule {}
