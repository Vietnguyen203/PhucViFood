import { AffiliateCustomersService } from '../stats/affiliate-customers.service';
import { Controller, Get, Headers, HttpCode, Inject, Logger, Param, Post, Query, Req, Res } from '@nestjs/common';
import { AppException, openChangeStream, ParamTypes, ValidBody } from '@phucvi/shared-library/api';
import { CurrentUser, Public, Roles, type AuthUser } from '@phucvi/shared-library/auth';
import { MAILER, sendSafely, type Mailer } from '@phucvi/shared-library/mail';
import type { Request, Response } from 'express';
import { AffiliateClient, toClientError } from '../clients/clients';
import { IDEMPOTENCY_KEY_REGEX } from '../common/validators';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { VnpayService } from '../payments/vnpay.service';
import { SettingsService } from '../settings/settings.service';
import { AdminStatsService } from '../stats/admin-stats.service';
import { AdminReasonDto, CareNoteDto, CustomerCancelDto, PaymentDto, PhoneDto, PlaceOrderDto } from './dto';
import { OrderPlacementService } from './order-placement.service';
import { CustomerOrderHub, MAX_CUSTOMER_STREAMS } from './customer-order-hub';
import { buildOrderConfirmation } from './order-email';
import { firstForwardedIp, sendPurchase } from './meta-capi';
import { customerUserIdFrom } from './optional-auth';
import { AffiliateOrdersService, MyOrdersService, OrdersService, TeamOrdersService } from './orders.service';
import { toPublicView } from './views';

/** API công khai cho khách (không cần tài khoản). */
@Public()
@Controller('public/orders')
export class PublicOrdersController {
  constructor(
    @Inject(OrderPlacementService) private readonly placement: OrderPlacementService,
    @Inject(OrdersService) private readonly orders: OrdersService,
    @Inject(SettingsService) private readonly settings: SettingsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(MAILER) private readonly mailer: Mailer,
    @Inject(VnpayService) private readonly vnpay: VnpayService,
  ) {}

  private readonly logger = new Logger('OrderMail');

  /**
   * Đặt hàng. Header `Idempotency-Key` (8-100 ký tự chữ, số, . _ -) giúp bấm đúp hoặc thử lại không tạo đơn trùng:
   * cùng khóa thì trả lại đúng đơn cũ (HTTP 200, replayed=true).
   */
  @Post() @ParamTypes(Object, String, String, Object, Object)
  async place(
    @ValidBody(PlaceOrderDto) dto: PlaceOrderDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Res({ passthrough: true }) res: Response,
    @Req() req: Request,
  ) {
    if (dto.paymentMethod === 'VNPAY' && !this.vnpay.enabled) throw AppException.businessRule('Thanh toán VNPay chưa được bật, vui lòng chọn cách thanh toán khác');
    if (dto.paymentMethod === 'BANK_QR' && !(await this.settings.bankTransferEnabled())) {
      throw AppException.businessRule('Cửa hàng tạm thời chưa nhận chuyển khoản, vui lòng chọn thanh toán khi nhận hàng');
    }
    if (idempotencyKey !== undefined && !IDEMPOTENCY_KEY_REGEX.test(idempotencyKey)) {
      throw AppException.validation([{ field: 'Idempotency-Key', messages: ['gồm 8-100 ký tự chữ, số, dấu chấm, gạch dưới hoặc gạch ngang'] }]);
    }
    // Khách đã đăng nhập (vai trò CUSTOMER): đơn gắn với tài khoản để xem lại ở /my-orders. Không có hoặc token sai: khách vãng lai.
    const { order, replayed } = await this.placement.place(dto, idempotencyKey, customerUserIdFrom(authorization, this.config.jwt));
    res.status(replayed ? 200 : 201);
    const view = toPublicView(order, await this.settings.bankAccount());
    // Thư xác nhận chỉ cho đơn mới (không gửi lại khi bấm đúp/thử lại) và khi khách có nhập email. Gửi nền: lỗi thư không làm hỏng đơn.
    if (!replayed && dto.customer.email) {
      void sendSafely(this.mailer, buildOrderConfirmation(view, dto.customer.email, this.config.mail.publicBaseUrl), (e) => this.logger.error(`Không gửi được thư xác nhận đơn ${order.code}: ${e instanceof Error ? e.message : e}`));
    }
    // Báo đơn mới cho quảng cáo Facebook (chỉ khi đã cấu hình và khách đồng ý cookie quảng cáo). Gửi nền.
    if (!replayed) {
      void sendPurchase(this.config.metaCapi, {
        code: order.code, totalAmount: order.totalAmount, placedAt: order.placedAt, phone: order.shipPhone, email: dto.customer.email,
        items: (order.items ?? []).map((i) => ({ productId: i.productId, quantity: i.quantity, unitPrice: i.unitPrice })),
      }, { cookieHeader: req.headers.cookie, clientIp: firstForwardedIp(req.headers['x-forwarded-for']), userAgent: req.headers['user-agent'], sourceUrl: req.headers.referer });
    }
    // Đơn VNPay: kèm link sang cổng thanh toán để giao diện chuyển khách đi ngay.
    const paymentUrl = view.onlinePayment ? this.vnpay.paymentUrl(order, req.ip ?? '') : undefined;
    return { ...view, paymentUrl, replayed };
  }

  /** Tra cứu đơn bằng mã đơn và SĐT đã dùng khi đặt hàng. */
  @Get(':code') @ParamTypes(String, String)
  track(@Param('code') code: string, @Query('phone') phone: string) {
    return this.orders.publicView(code, phone ?? '');
  }

  /** Khách thanh toán (hoặc thanh toán lại) đơn VNPay chưa trả, còn hạn: trả link sang cổng VNPay. Xác thực bằng SĐT như tra cứu đơn. */
  @Post(':code/pay-url') @HttpCode(200) @ParamTypes(String, Object, Object)
  async payUrl(@Param('code') code: string, @ValidBody(PhoneDto) dto: PhoneDto, @Req() req: Request) {
    return { url: this.vnpay.paymentUrl(await this.orders.findForCustomer(code, dto.phone), req.ip ?? '') };
  }

  @Post(':code/confirm-received') @HttpCode(200) @ParamTypes(String, Object)
  confirmReceived(@Param('code') code: string, @ValidBody(PhoneDto) dto: PhoneDto) {
    return this.orders.confirmReceived(code, dto.phone);
  }

  @Post(':code/cancel') @HttpCode(200) @ParamTypes(String, Object)
  cancel(@Param('code') code: string, @ValidBody(CustomerCancelDto) dto: CustomerCancelDto) {
    return this.orders.cancelByCustomer(code, dto.phone, dto.reason);
  }
}

/** Khách đã đăng nhập xem lịch sử đơn của mình. */
@Roles('CUSTOMER')
@Controller('my-orders')
export class MyOrdersController {
  constructor(
    @Inject(MyOrdersService) private readonly orders: MyOrdersService,
    @Inject(CustomerOrderHub) private readonly hub: CustomerOrderHub,
  ) {}

  @Get() @ParamTypes(Object, Object)
  list(@CurrentUser() user: AuthUser, @Query() query: Record<string, unknown>) {
    return this.orders.list(query, { userId: user.id });
  }

  /** Luồng SSE báo chuông của khách tải lại khi đơn của chính khách đổi (khai báo trước `:code`). */
  @Get('stream') @ParamTypes(Object, Object, Object)
  stream(@CurrentUser() user: AuthUser, @Req() req: Request, @Res() res: Response): void {
    openChangeStream(req, res, this.hub, { maxStreams: MAX_CUSTOMER_STREAMS, key: user.id });
  }

  @Get(':code') @ParamTypes(Object, String)
  detail(@CurrentUser() user: AuthUser, @Param('code') code: string) {
    return this.orders.detail(user.id, code);
  }
}

/** Quản trị đơn hàng (ADMIN; CSKH chỉ xem danh sách và chi tiết). */
@Roles('ADMIN')
@Controller('orders')
export class AdminOrdersController {
  constructor(
    @Inject(OrdersService) private readonly orders: OrdersService,
    @Inject(AdminStatsService) private readonly stats: AdminStatsService,
  ) {}

  /** Số liệu tổng quan: đơn theo trạng thái, doanh thu hôm nay/7/30 ngày, doanh thu 14 ngày gần nhất. Khai báo trước ':id'. */
  @Get('stats')
  overview() {
    return this.stats.overview();
  }

  /** Báo cáo theo khoảng ngày: ?from=yyyy-mm-dd&to=yyyy-mm-dd (tối đa 366 ngày). Khai báo trước ':id'. */
  @Get('report') @ParamTypes(Object)
  report(@Query() query: Record<string, unknown>) {
    return this.stats.report(query.from, query.to);
  }

  /** Đơn và doanh thu theo nguồn (CTV/team, kênh): ?from=yyyy-mm-dd&to=yyyy-mm-dd. Khai báo trước ':id'. */
  @Get('sources') @ParamTypes(Object)
  sources(@Query() query: Record<string, unknown>) {
    return this.stats.sources(query.from, query.to);
  }

  /** Hàng chờ CSKH: đơn đã giao chưa hoàn tất, lâu nhất lên đầu. Khai báo trước ':id'. */
  @Get('cskh-queue') @ParamTypes(Object)
  cskhQueue(@Query() query: Record<string, unknown>) {
    return this.orders.cskhQueue(query);
  }

  /** CSKH (SUPPORT) cũng xem được danh sách và chi tiết đơn, không thao tác được. */
  @Get() @Roles('ADMIN', 'SUPPORT') @ParamTypes(Object)
  list(@Query() query: Record<string, unknown>) {
    return this.orders.list(query);
  }

  @Get(':id') @Roles('ADMIN', 'SUPPORT') @ParamTypes(String)
  detail(@Param('id') id: string) {
    return this.orders.getDetail(id);
  }

  @Post(':id/confirm') @HttpCode(200) @ParamTypes(Object, String)
  confirm(@CurrentUser() admin: AuthUser, @Param('id') id: string) {
    return this.orders.adminTransition(id, 'CONFIRMED', admin.id);
  }

  @Post(':id/ship') @HttpCode(200) @ParamTypes(Object, String)
  ship(@CurrentUser() admin: AuthUser, @Param('id') id: string) {
    return this.orders.adminTransition(id, 'SHIPPING', admin.id);
  }

  @Post(':id/deliver') @HttpCode(200) @ParamTypes(Object, String)
  deliver(@CurrentUser() admin: AuthUser, @Param('id') id: string) {
    return this.orders.adminTransition(id, 'DELIVERED', admin.id);
  }

  /** Admin chuyển hoàn tất sau khi CSKH xử lý (khách không tự xác nhận). */
  @Post(':id/complete') @HttpCode(200) @ParamTypes(Object, String)
  complete(@CurrentUser() admin: AuthUser, @Param('id') id: string) {
    return this.orders.adminTransition(id, 'COMPLETED', admin.id, { receivedBy: 'ADMIN' });
  }

  @Post(':id/cancel') @HttpCode(200) @ParamTypes(Object, String, Object)
  cancel(@CurrentUser() admin: AuthUser, @Param('id') id: string, @ValidBody(AdminReasonDto) dto: AdminReasonDto) {
    return this.orders.adminTransition(id, 'CANCELLED', admin.id, { reason: dto.reason });
  }

  @Post(':id/return') @HttpCode(200) @ParamTypes(Object, String, Object)
  returnOrder(@CurrentUser() admin: AuthUser, @Param('id') id: string, @ValidBody(AdminReasonDto) dto: AdminReasonDto) {
    return this.orders.adminTransition(id, 'RETURNED', admin.id, { reason: dto.reason });
  }

  @Post(':id/payment') @HttpCode(200) @ParamTypes(Object, String, Object)
  payment(@CurrentUser() admin: AuthUser, @Param('id') id: string, @ValidBody(PaymentDto) dto: PaymentDto) {
    return this.orders.setPayment(id, admin.id, dto);
  }

  @Post(':id/care-notes') @ParamTypes(Object, String, Object)
  careNote(@CurrentUser() admin: AuthUser, @Param('id') id: string, @ValidBody(CareNoteDto) dto: CareNoteDto) {
    return this.orders.addCareNote(id, admin.id, dto);
  }
}

/**
 * Đơn do mình giới thiệu. CTV: khách chỉ hiện tên viết tắt. Team kinh doanh (người của công ty): đủ người nhận, SĐT, địa chỉ
 * và được đổi trạng thái đơn của team (xác nhận, giao, đã giao, hủy).
 */
@Roles('AFFILIATE', 'TEAM')
@Controller('me/orders')
export class AffiliateOrdersController {
  constructor(
    @Inject(AffiliateOrdersService) private readonly orders: AffiliateOrdersService,
    @Inject(TeamOrdersService) private readonly teamOrders: TeamOrdersService,
    @Inject(OrdersService) private readonly admin: OrdersService,
    @Inject(AffiliateClient) private readonly affiliates: AffiliateClient,
  ) {}

  private view(user: AuthUser) {
    return user.role === 'TEAM' ? this.teamOrders : this.orders;
  }

  private async teamActor(user: AuthUser) {
    return { userId: user.id, affiliateId: await this.affiliateIdOf(user) };
  }

  private async affiliateIdOf(user: AuthUser): Promise<string> {
    let found;
    try {
      found = await this.affiliates.lookupByUser(user.id);
    } catch (e) {
      throw toClientError(e, 'Không tra được hồ sơ cộng tác viên, vui lòng thử lại');
    }
    if (!found) throw AppException.notFound('Tài khoản chưa có hồ sơ cộng tác viên');
    return found.affiliateId;
  }

  @Get() @ParamTypes(Object, Object)
  async list(@CurrentUser() user: AuthUser, @Query() query: Record<string, unknown>) {
    return this.view(user).list(query, { affiliateId: await this.affiliateIdOf(user) });
  }

  @Get(':id') @ParamTypes(Object, String)
  async get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.view(user).findOne(id, { affiliateId: await this.affiliateIdOf(user) });
  }

  @Post(':id/confirm') @Roles('TEAM') @HttpCode(200) @ParamTypes(Object, String)
  async confirm(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.admin.teamTransition(id, 'CONFIRMED', await this.teamActor(user));
  }

  @Post(':id/ship') @Roles('TEAM') @HttpCode(200) @ParamTypes(Object, String)
  async ship(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.admin.teamTransition(id, 'SHIPPING', await this.teamActor(user));
  }

  @Post(':id/deliver') @Roles('TEAM') @HttpCode(200) @ParamTypes(Object, String)
  async deliver(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.admin.teamTransition(id, 'DELIVERED', await this.teamActor(user));
  }

  @Post(':id/cancel') @Roles('TEAM') @HttpCode(200) @ParamTypes(Object, String, Object)
  async cancel(@CurrentUser() user: AuthUser, @Param('id') id: string, @ValidBody(AdminReasonDto) dto: AdminReasonDto) {
    return this.admin.teamTransition(id, 'CANCELLED', await this.teamActor(user), { reason: dto.reason });
  }
}

/**
 * Khách hàng do CTV giới thiệu: danh sách và số liệu cho biểu đồ. CTV: chỉ tên viết tắt và tỉnh/thành.
 * Team kinh doanh: đủ họ tên, SĐT, địa chỉ (theo đơn gần nhất) để chăm sóc khách.
 */
@Roles('AFFILIATE', 'TEAM')
@Controller('me/customers')
export class AffiliateCustomersController {
  constructor(
    @Inject(AffiliateCustomersService) private readonly customers: AffiliateCustomersService,
    @Inject(AffiliateClient) private readonly affiliates: AffiliateClient,
  ) {}

  private async affiliateIdOf(user: AuthUser): Promise<string> {
    let found;
    try {
      found = await this.affiliates.lookupByUser(user.id);
    } catch (e) {
      throw toClientError(e, 'Không tra được hồ sơ cộng tác viên, vui lòng thử lại');
    }
    if (!found) throw AppException.notFound('Tài khoản chưa có hồ sơ cộng tác viên');
    return found.affiliateId;
  }

  /** Số liệu cho biểu đồ: tổng khách, khách quay lại, khách mới theo ngày (30 ngày) hoặc tháng (12 tháng), theo tỉnh, khách nhiều đơn nhất. */
  @Get('summary') @ParamTypes(Object, Object)
  async summary(@CurrentUser() user: AuthUser, @Query('interval') interval?: string) {
    return this.customers.summary(await this.affiliateIdOf(user), interval, new Date(), user.role === 'TEAM');
  }

  @Get() @ParamTypes(Object, Object)
  async list(@CurrentUser() user: AuthUser, @Query() query: Record<string, unknown>) {
    return this.customers.list(await this.affiliateIdOf(user), query, user.role === 'TEAM');
  }
}
