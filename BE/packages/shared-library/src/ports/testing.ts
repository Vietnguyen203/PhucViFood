// CHỈ DÙNG TRONG TEST. Cổng gọi qua HTTP tới máy chủ giả có đường dẫn /internal/* như API nội bộ cũ, để e2e của từng
// miền dựng riêng một miền (AppModule.forRoot) và giả lập miền khác (trả lỗi, treo, sập) bằng máy chủ HTTP giả.
// App thật dùng cổng trong tiến trình (xem index.ts), không dùng tệp này.
import { DynamicModule, Global, Logger, Module, type Provider } from '@nestjs/common';
import { callDownstream, DownstreamError } from '../http/downstream';
import { createDownstreamTarget, type ResilienceConfig } from '../http/resilience';
import {
  AFFILIATE_PORT, callPort, CUSTOMER_PORT, ORDERS_PORT, STOCK_PORT,
  type AffiliatePort, type CustomerPort, type OrdersPort, type StockPort,
} from './index';

export interface HttpPortsOptions {
  /** Địa chỉ gốc của máy chủ giả cho từng miền (vd http://127.0.0.1:1234/api); bỏ trống thì không đăng ký cổng đó. */
  urls: Partial<Record<'catalog' | 'affiliate' | 'customer' | 'ordering', string>>;
  internalKey?: string;
  timeoutMs?: number;
  resilience?: ResilienceConfig;
}

@Global()
@Module({})
export class HttpPortsModule {
  static forRoot(options: HttpPortsOptions): DynamicModule {
    const call = (service: string, url: string) => {
      const target = createDownstreamTarget(
        { service, baseUrl: url, internalKey: options.internalKey ?? '', timeoutMs: options.timeoutMs ?? 5000 },
        options.resilience,
        new Logger(`HttpPort:${service}`),
      );
      return <T>(method: 'GET' | 'POST', path: string, body?: unknown) =>
        callDownstream<T>(target, method, path, body, { idempotent: true });
    };
    const providers: Provider[] = [];
    const { catalog, affiliate, customer, ordering } = options.urls;
    if (catalog) {
      const c = call('catalog', catalog);
      providers.push({ provide: STOCK_PORT, useValue: {
        reserve: (body) => c('POST', '/internal/stock/reserve', body),
        release: (body) => c('POST', '/internal/stock/release', body),
      } satisfies StockPort });
    }
    if (affiliate) {
      const c = call('affiliate', affiliate);
      providers.push({ provide: AFFILIATE_PORT, useValue: {
        resolveAttribution: (body) => c('POST', '/internal/attribution/resolve', body),
        byUser: (userId) => c('GET', `/internal/affiliates/by-user/${userId}`),
        referralContext: (body) => c('POST', '/internal/referrals/context', body),
      } satisfies AffiliatePort });
    }
    if (customer) {
      const c = call('customer', customer);
      providers.push({ provide: CUSTOMER_PORT, useValue: {
        upsert: (body) => c('POST', '/internal/customers/upsert', body),
        contact: (id) => c('GET', `/internal/customers/${encodeURIComponent(id)}/contact`),
      } satisfies CustomerPort });
    }
    if (ordering) {
      const c = call('ordering', ordering);
      providers.push({ provide: ORDERS_PORT, useValue: {
        existence: (body) => c('POST', '/internal/orders/existence', body),
        customerOrderStats: (body) => c('POST', '/internal/customers/order-stats', body),
        recentOrders: (customerId, limit) => c('GET', `/internal/customers/${customerId}/orders?limit=${limit}`),
        teamRevenue: (body) => c('POST', '/internal/affiliates/team-revenue', body),
      } satisfies OrdersPort });
    }
    return { module: HttpPortsModule, providers, exports: providers.map((p) => (p as { provide: symbol }).provide) };
  }
}

/** Gói app của một miền cùng các cổng HTTP giả thành một module gốc cho NestFactory.create. */
export function withHttpPorts(root: DynamicModule, options: HttpPortsOptions): DynamicModule {
  class HttpPortsTestRoot {}
  return { module: HttpPortsTestRoot, imports: [HttpPortsModule.forRoot(options), root] };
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
