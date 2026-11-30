import { Controller, HttpCode, Inject, Module, Post } from '@nestjs/common';
import { ParamTypes, ValidBody } from '@phucvi/shared-library/api';
import { Public, Roles } from '@phucvi/shared-library/auth';
import { createCrudController } from '@phucvi/shared-library/crud';
import { CheckVoucherDto, CreateVoucherDto, UpdateVoucherDto } from './dto';
import { VOUCHERS_SERVICE, VouchersService } from './vouchers.service';

/** Khách kiểm tra mã giảm giá ở bước thanh toán (không cần đăng nhập). */
@Public()
@Controller('public/vouchers')
class PublicVouchersController {
  constructor(@Inject(VouchersService) private readonly vouchers: VouchersService) {}

  @Post('check') @HttpCode(200) @ParamTypes(Object)
  check(@ValidBody(CheckVoucherDto) dto: CheckVoucherDto) {
    return this.vouchers.check(dto);
  }
}

// ADMIN: CRUD mã giảm giá.
const VouchersAdminCrud = createCrudController({
  path: 'vouchers', service: VOUCHERS_SERVICE, createDto: CreateVoucherDto, updateDto: UpdateVoucherDto, decorators: [Roles('ADMIN')],
});

@Module({
  controllers: [PublicVouchersController, VouchersAdminCrud as never],
  providers: [VouchersService, { provide: VOUCHERS_SERVICE, useExisting: VouchersService }],
})
export class VouchersModule {}
