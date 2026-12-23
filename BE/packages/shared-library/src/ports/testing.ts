// CHỈ DÙNG TRONG TEST. Dựng riêng app của một miền (AppModule.forRoot) và thay các miền khác bằng cổng giả trong tiến trình,
// đúng như app thật gọi nhau (xem index.ts): cổng giả ném AppException hoặc Error thì `callPort` của client đổi thành DownstreamError.
import { DynamicModule, Global, Module, type Provider } from '@nestjs/common';
import { DownstreamError } from '../http';
import {
  AFFILIATE_PORT, callPort, CUSTOMER_PORT, ORDERS_PORT, STOCK_PORT,
  type AffiliatePort, type CustomerPort, type OrdersPort, type StockPort,
} from './index';

/** Cổng giả của các miền khác; miền nào bỏ trống thì không đăng ký. */
export interface FakePorts { stock?: StockPort; affiliate?: AffiliatePort; customer?: CustomerPort; orders?: OrdersPort }

/** Gói app của một miền cùng các cổng giả thành một module gốc cho NestFactory.create. */
export function withPorts(root: DynamicModule, ports: FakePorts): DynamicModule {
  const tokens: Array<[symbol, unknown]> = [[STOCK_PORT, ports.stock], [AFFILIATE_PORT, ports.affiliate], [CUSTOMER_PORT, ports.customer], [ORDERS_PORT, ports.orders]];
  const providers: Provider[] = tokens.filter(([, v]) => v).map(([provide, useValue]) => ({ provide, useValue }));
  @Global() @Module({ providers, exports: providers.map((p) => (p as { provide: symbol }).provide) })
  class FakePortsModule {}
  class FakePortsTestRoot {}
  return { module: FakePortsTestRoot, imports: [FakePortsModule, root] };
}

/**
 * Gọi cổng thật của app theo đường dẫn /internal/* cũ, trả { status, body } như phản hồi HTTP trước đây
 * ({ success, data } hoặc { success: false, error }), để test nghiệp vụ của cổng giữ nguyên cách kiểm tra.
 */
export async function portRequest(
  app: { get(token: symbol): unknown }, method: string, pathAndQuery: string, body?: unknown,
): Promise<{ status: number; body: any }> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const url = new URL(pathAndQuery, 'http://x');
  const p = url.pathname;
  const route = (): [string, () => Promise<unknown>] => {
    const stock = () => app.get(STOCK_PORT) as StockPort;
    const aff = () => app.get(AFFILIATE_PORT) as AffiliatePort;
    const cus = () => app.get(CUSTOMER_PORT) as CustomerPort;
    const ord = () => app.get(ORDERS_PORT) as OrdersPort;
    const b = body as never;
    let m: RegExpExecArray | null;
    if (method === 'POST' && p === '/internal/stock/reserve') return ['catalog', () => stock().reserve(b)];
    if (method === 'POST' && p === '/internal/stock/release') return ['catalog', () => stock().release(b)];
    if (method === 'POST' && p === '/internal/attribution/resolve') return ['affiliate', () => aff().resolveAttribution(b)];
    if (method === 'POST' && p === '/internal/referrals/context') return ['affiliate', () => aff().referralContext(b)];
    if (method === 'GET' && (m = /^\/internal\/affiliates\/by-user\/([^/]+)$/.exec(p))) return ['affiliate', () => aff().byUser(decodeURIComponent(m![1]))];
    if (method === 'POST' && p === '/internal/customers/upsert') return ['customer', () => cus().upsert(b)];
    if (method === 'GET' && (m = /^\/internal\/customers\/([^/]+)\/contact$/.exec(p))) return ['customer', () => cus().contact(decodeURIComponent(m![1]))];
    if (method === 'POST' && p === '/internal/orders/existence') return ['ordering', () => ord().existence(b)];
    if (method === 'POST' && p === '/internal/customers/order-stats') return ['ordering', () => ord().customerOrderStats(b)];
    if (method === 'GET' && (m = /^\/internal\/customers\/([^/]+)\/orders$/.exec(p))) {
      const limit = url.searchParams.get('limit');
      return ['ordering', () => ord().recentOrders(decodeURIComponent(m![1]), limit === null ? 10 : Number(limit))];
    }
    if (method === 'POST' && p === '/internal/affiliates/team-revenue') return ['ordering', () => ord().teamRevenue(b)];
    throw new Error(`portRequest: chưa có cổng cho ${method} ${p}`);
  };
  const [service, fn] = route();
  try {
    return { status: 200, body: { success: true, data: await callPort(service, fn) } };
  } catch (e) {
    if (!(e instanceof DownstreamError)) throw e;
    return { status: e.status ?? 503, body: { success: false, error: { code: e.code, message: e.message, details: e.details } } };
  }
}
