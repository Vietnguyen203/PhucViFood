import type { EventEnvelope } from '../contracts/events';
import type { EventPublisher, RelayLogger } from './outbox';
import type { SubscribeOptions } from './rabbitmq';

/** RABBITMQ_URL có tiền tố này thì dùng bus trong tiến trình thay cho RabbitMQ (bản chạy gộp trên hosting). */
export const IN_PROCESS_URL_PREFIX = 'memory:';

export const isInProcessUrl = (url: string): boolean => url.trim().toLowerCase().startsWith(IN_PROCESS_URL_PREFIX);

const silent: RelayLogger = { log() {}, warn() {}, error() {} };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Bus sự kiện trong tiến trình: một bản dùng chung cho mọi service chạy cùng tiến trình (lưu ở globalThis để vẫn là
 * một bản dù module bị nạp nhiều lần).
 */
export class InProcessBus {
  private readonly subscriptions: SubscribeOptions[] = [];
  private opened = false;

  static shared(): InProcessBus {
    const g = globalThis as { __phucviInProcessBus?: InProcessBus };
    return (g.__phucviInProcessBus ??= new InProcessBus());
  }

  /**
   * Mở bus sau khi MỌI service trong tiến trình đã đăng ký consumer. Trước đó `publish` báo lỗi để relay giữ sự kiện
   * lại outbox: nếu không, sự kiện gửi lúc consumer của service khởi động sau chưa đăng ký sẽ bị coi là đã gửi và mất.
   */
  open(): void {
    this.opened = true;
  }

  get isOpen(): boolean {
    return this.opened;
  }

  add(sub: SubscribeOptions): void {
    if (this.subscriptions.some((s) => s.queue === sub.queue)) throw new Error(`Queue "${sub.queue}" đã được đăng ký`);
    this.subscriptions.push(sub);
  }

  matching(type: string): SubscribeOptions[] {
    return this.subscriptions.filter((s) => (s.routingKeys as string[]).includes(type));
  }

  /** Chỉ dùng trong test. */
  reset(): void {
    this.subscriptions.length = 0;
    this.opened = false;
  }
}

/**
 * Thay RabbitMqClient khi chạy gộp (cùng giao diện connect/publish/subscribe/close).
 *
 * Đảm bảo giữ nguyên nhờ outbox + inbox:
 * - `publish` gọi lần lượt mọi consumer đăng ký loại sự kiện đó và CHỜ chúng xử lý xong. Consumer lỗi được thử lại
 *   tại chỗ (`maxAttempts`, chờ `retryDelayMs` x số lần); vẫn lỗi thì `publish` ném lỗi, relay để nguyên dòng outbox
 *   (chưa gửi) và gửi lại sau theo backoff. Vì vậy sự kiện không mất kể cả khi tiến trình tắt giữa chừng.
 * - Gửi lại thì mọi consumer nhận lại; consumer nào đã xử lý được inbox (`processOnce`) bỏ qua, nên không bị trùng.
 * - Không có dead-letter queue: sự kiện lỗi mãi nằm lại outbox với `last_error`, chỉ chặn các sự kiện sau của cùng
 *   aggregate.
 */
export class InProcessClient implements EventPublisher {
  private readonly logger: RelayLogger;

  constructor(
    private readonly bus: InProcessBus = InProcessBus.shared(),
    logger?: RelayLogger,
  ) {
    this.logger = logger ?? silent;
  }

  async connect(): Promise<void> {
    /* không có kết nối */
  }

  async subscribe(options: SubscribeOptions): Promise<void> {
    this.bus.add(options);
  }

  async publish(envelope: EventEnvelope): Promise<void> {
    if (!this.bus.isOpen) throw new Error('Bus sự kiện chưa mở (các service chưa khởi động xong)');
    const failures: string[] = [];
    for (const sub of this.bus.matching(envelope.type)) {
      const error = await this.deliver(sub, envelope);
      if (error) failures.push(`${sub.queue}: ${error}`);
    }
    if (failures.length) throw new Error(`Xử lý ${envelope.type} lỗi ở ${failures.join('; ')}`);
  }

  /** Giao cho một consumer, thử lại tại chỗ. Trả về thông báo lỗi cuối cùng, hoặc null nếu thành công. */
  private async deliver(sub: SubscribeOptions, envelope: EventEnvelope): Promise<string | null> {
    const maxAttempts = sub.maxAttempts ?? 3;
    const retryDelay = sub.retryDelayMs ?? 2000;
    for (let attempt = 1; ; attempt++) {
      try {
        // Sao chép như khi đi qua broker: consumer không sửa được bản của consumer khác.
        await sub.handler(structuredClone(envelope));
        return null;
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        if (attempt >= maxAttempts) {
          this.logger.error(`Xử lý ${envelope.type} (${envelope.id}) ở ${sub.queue} lỗi ${attempt} lần: ${reason}`);
          return reason;
        }
        this.logger.warn(`Xử lý ${envelope.type} (${envelope.id}) ở ${sub.queue} lỗi lần ${attempt}, thử lại sau ${retryDelay * attempt}ms: ${reason}`);
        await sleep(retryDelay * attempt);
      }
    }
  }

  async close(): Promise<void> {
    /* không có kết nối */
  }
}
