import {
  DynamicModule, Global, Inject, Injectable, InjectionToken, Logger, Module, OnApplicationBootstrap, OnApplicationShutdown,
} from '@nestjs/common';
import type { ServiceName } from '../contracts/events';
import { Inbox } from './inbox';
import { MessagingMaintenance, purgeOptionsFromEnv, type PurgeOptions } from './maintenance';
import { OutboxEventInput, OutboxRelay, OutboxWriter, RelayOptions } from './outbox';
import { InProcessBus, InProcessClient, isInProcessUrl } from './in-process';
import { RabbitMqClient } from './rabbitmq';
import type { RawExecutor, TableRef, TransactionalClient } from './sql';
import type { EventType } from '../contracts/events';

export const MESSAGING_OPTIONS = Symbol('MESSAGING_OPTIONS');
export const MESSAGING_PRISMA = Symbol('MESSAGING_PRISMA');
export const RABBITMQ_CLIENT = Symbol('RABBITMQ_CLIENT');

export interface MessagingModuleOptions {
  serviceName: ServiceName;
  /** `amqp://...` dùng RabbitMQ; `memory://` dùng bus trong tiến trình (bản chạy gộp, xem in-process.ts). */
  rabbitUrl: string;
  /** Token provider của PrismaClient của service (đã đăng ký trong module). */
  prismaToken: InjectionToken;
  /** Các miền có bảng outbox (mỗi service thường có một; affiliate có 2: affiliate, commission). */
  outboxSchemas: string[];
  /** Các miền có bảng inbox_events. */
  inboxSchemas?: string[];
  /** Tên bảng outbox riêng của một miền (mặc định outbox_events), vd { user: 'user_outbox_events' }. */
  outboxTables?: Record<string, string>;
  /** Tên bảng inbox riêng của một miền (mặc định inbox_events), vd { user: 'user_inbox_events' }. */
  inboxTables?: Record<string, string>;
  /** Tên miền ghi vào envelope.source theo từng outbox schema (mặc định serviceName), dùng cho app monolith. */
  outboxSources?: Record<string, ServiceName>;
  /** Tắt relay (vd trong test hoặc khi chạy tiến trình riêng). Mặc định bật. */
  relay?: RelayOptions & { enabled?: boolean };
  /**
   * Dọn định kỳ outbox đã gửi và inbox đã xử lý (mặc định bật; giữ outbox 7 ngày, inbox 30 ngày). Có thể chỉnh bằng biến môi trường
   * OUTBOX_PURGE_ENABLED, OUTBOX_RETENTION_DAYS, INBOX_RETENTION_DAYS, MAINTENANCE_INTERVAL_MS; giá trị truyền ở đây được ưu tiên.
   */
  purge?: PurgeOptions;
}

/** Báo cho relay của một schema biết vừa có sự kiện mới (relay quét sớm thay vì chờ lượt dự phòng). */
@Injectable()
export class OutboxSignal {
  private readonly listeners = new Map<string, () => void>();
  on(schema: string, listener: () => void): void { this.listeners.set(schema, listener); }
  notify(schema: string): void { this.listeners.get(schema)?.(); }
}

/** Ghi sự kiện vào outbox của một schema, trong transaction của nghiệp vụ. */
@Injectable()
export class OutboxService {
  private readonly writers = new Map<string, OutboxWriter>();

  constructor(@Inject(MESSAGING_OPTIONS) options: MessagingModuleOptions, @Inject(OutboxSignal) private readonly signal: OutboxSignal) {
    for (const schema of options.outboxSchemas) {
      this.writers.set(schema, new OutboxWriter(outboxTable(options, schema), options.outboxSources?.[schema] ?? options.serviceName));
    }
  }

  async add<T extends EventType>(schema: string, tx: RawExecutor, event: OutboxEventInput<T>) {
    const writer = this.writers.get(schema);
    if (!writer) throw new Error(`Schema "${schema}" chưa khai báo trong outboxSchemas`);
    const envelope = await writer.add(tx, event);
    this.signal.notify(schema);
    return envelope;
  }
}

/** Bảng outbox của một miền (theo outboxTables, mặc định outbox_events). */
export function outboxTable(options: Pick<MessagingModuleOptions, 'outboxTables'>, schema: string): TableRef {
  const table = options.outboxTables?.[schema];
  return table ? { schema, table } : { schema };
}

/** Bảng inbox của một miền (theo inboxTables, mặc định inbox_events). */
export function inboxTable(options: Pick<MessagingModuleOptions, 'inboxTables'>, schema: string): TableRef {
  const table = options.inboxTables?.[schema];
  return table ? { schema, table } : { schema };
}

/**
 * Lượt quét outbox dự phòng (ms) khi không có tín hiệu sự kiện mới: mặc định 30 phút để database được tự nghỉ
 * (Neon tính tiền theo giờ máy chạy). Sự kiện mới vẫn được gửi ngay nhờ OutboxSignal.
 */
export function outboxPollIntervalFromEnv(env: NodeJS.ProcessEnv): number {
  const v = Number(env.OUTBOX_POLL_INTERVAL_MS ?? 1_800_000);
  return Number.isInteger(v) && v >= 1_000 && v <= 86_400_000 ? v : 1_800_000;
}

@Injectable()
export class InboxService {
  private readonly inboxes = new Map<string, Inbox>();

  constructor(@Inject(MESSAGING_OPTIONS) options: MessagingModuleOptions) {
    for (const schema of options.inboxSchemas ?? []) this.inboxes.set(schema, new Inbox(inboxTable(options, schema)));
  }

  processOnce<R>(schema: string, tx: RawExecutor, messageId: string, consumer: string, handler: () => Promise<R>) {
    const inbox = this.inboxes.get(schema);
    if (!inbox) throw new Error(`Schema "${schema}" chưa khai báo trong inboxSchemas`);
    return inbox.processOnce(tx, messageId, consumer, handler);
  }
}

/** Client chỉ mở một transaction mỗi lúc: lời gọi $transaction sau chờ lời gọi trước xong. */
export function serialized(client: TransactionalClient): TransactionalClient {
  let tail: Promise<unknown> = Promise.resolve();
  return {
    $executeRawUnsafe: (query, ...values) => client.$executeRawUnsafe(query, ...values),
    $queryRawUnsafe: (query, ...values) => client.$queryRawUnsafe(query, ...values),
    $transaction: (fn, options) => {
      const run = tail.then(() => client.$transaction(fn, options));
      tail = run.catch(() => undefined);
      return run;
    },
  };
}

/** Kết nối RabbitMQ và chạy relay outbox theo vòng đời ứng dụng NestJS. */
@Injectable()
class MessagingLifecycle implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('Messaging');
  private relays: OutboxRelay[] = [];
  private waitOpen: NodeJS.Timeout | null = null;
  private maintenance: MessagingMaintenance | null = null;

  constructor(
    @Inject(MESSAGING_OPTIONS) private readonly options: MessagingModuleOptions,
    @Inject(MESSAGING_PRISMA) private readonly prisma: TransactionalClient,
    @Inject(RABBITMQ_CLIENT) private readonly rabbit: RabbitMqClient,
    @Inject(OutboxSignal) private readonly signal: OutboxSignal,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.rabbit.connect();
    this.startMaintenance();
    if (this.options.relay?.enabled === false) return;
    // Bus trong tiến trình xử lý consumer ngay trong lúc relay giữ transaction: lô nhỏ để không chạm hạn 30 giây.
    const base = { pollIntervalMs: outboxPollIntervalFromEnv(process.env), ...this.options.relay };
    const relay = isInProcessUrl(this.options.rabbitUrl) ? { batchSize: 10, ...base } : base;
    // Bus trong tiến trình: consumer chạy NGAY trong transaction của relay và cần thêm kết nối. Cho các relay chạy lần lượt,
    // để nhiều relay (6 miền, một pool nhỏ) không cùng giữ hết kết nối rồi chờ consumer không lấy được kết nối nào.
    const client = isInProcessUrl(this.options.rabbitUrl) ? serialized(this.prisma) : this.prisma;
    this.relays = this.options.outboxSchemas.map((schema) => {
      const r = new OutboxRelay(client, outboxTable(this.options, schema), this.rabbit, relay, this.logger);
      this.signal.on(schema, () => r.kick());
      return r;
    });
    if (!isInProcessUrl(this.options.rabbitUrl)) {
      this.relays.forEach((r) => r.start());
      return;
    }
    // Bus trong tiến trình: chỉ chạy relay khi mọi service đã khởi động xong (bus mở), tránh quét outbox lúc tiến trình
    // còn bận khởi động các service khác (dễ quá hạn mở transaction) và tránh gửi khi consumer chưa đăng ký.
    const bus = InProcessBus.shared();
    const startWhenOpen = () => {
      if (!bus.isOpen) return;
      if (this.waitOpen) clearInterval(this.waitOpen);
      this.waitOpen = null;
      this.relays.forEach((r) => r.start());
    };
    this.waitOpen = setInterval(startWhenOpen, 500);
    startWhenOpen();
  }

  private startMaintenance(): void {
    const fromEnv = purgeOptionsFromEnv(process.env);
    fromEnv.warnings.forEach((w) => this.logger.warn(w));
    // Giá trị truyền trực tiếp thắng biến môi trường; undefined thì rơi về biến môi trường rồi mặc định.
    const defined = Object.fromEntries(Object.entries(this.options.purge ?? {}).filter(([, v]) => v !== undefined));
    this.maintenance = new MessagingMaintenance(
      this.prisma,
      this.options.outboxSchemas.map((schema) => outboxTable(this.options, schema)),
      (this.options.inboxSchemas ?? []).map((schema) => inboxTable(this.options, schema)),
      { ...fromEnv.options, ...defined }, this.logger,
    );
    this.maintenance.start();
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.waitOpen) clearInterval(this.waitOpen);
    await this.maintenance?.stop();
    await Promise.all(this.relays.map((r) => r.stop()));
    await this.rabbit.close();
  }
}

@Global()
@Module({})
export class MessagingModule {
  static forRoot(options: MessagingModuleOptions): DynamicModule {
    return {
      module: MessagingModule,
      providers: [
        { provide: MESSAGING_OPTIONS, useValue: options },
        { provide: MESSAGING_PRISMA, useExisting: options.prismaToken },
        {
          provide: RABBITMQ_CLIENT,
          // Cùng giao diện connect/publish/subscribe/close nên consumer không cần biết đang chạy kiểu nào.
          useFactory: () => isInProcessUrl(options.rabbitUrl)
            ? (new InProcessClient(undefined, new Logger('EventBus')) as unknown as RabbitMqClient)
            : new RabbitMqClient({ url: options.rabbitUrl, serviceName: options.serviceName, logger: new Logger('RabbitMQ') }),
        },
        OutboxSignal,
        OutboxService,
        InboxService,
        MessagingLifecycle,
      ],
      exports: [OutboxService, InboxService, RABBITMQ_CLIENT],
    };
  }
}
