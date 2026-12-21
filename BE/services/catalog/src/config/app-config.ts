import { readJwtConfig, type JwtConfig } from '@phucvi/shared-library/auth';
import { readResilienceEnv, type ResilienceConfig } from '@phucvi/shared-library/http';

export const APP_CONFIG = Symbol('APP_CONFIG');

export interface AppConfig {
  port: number;
  rabbitUrl: string;
  corsOrigins: string[];
  jwt: JwtConfig;
  /** Khóa dùng cho API nội bộ giữa các service (ordering gọi giữ hàng, trả hàng). */
  internalApiKey: string;
  /** Queue nhận sự kiện đơn hàng để trả hàng khi đơn bị hủy. */
  eventQueue: string;
  /** Tắt relay outbox (dùng khi test hoặc chạy relay ở tiến trình riêng). */
  relayEnabled: boolean;
  /** Địa chỉ ordering, để hỏi đơn nào có thật khi dọn hàng giữ cho đơn không được tạo. */
  orderingUrl: string;
  downstreamTimeoutMs: number;
  downstreamResilience: ResilienceConfig;
  /** Job trả hàng đã giữ cho đơn không tồn tại. */
  orphanSweepEnabled: boolean;
  orphanSweepIntervalMs: number;
  /** Chỉ xét lần giữ hàng cũ hơn số phút này (đủ lâu để ordering đã tạo xong đơn nếu có). */
  orphanMinAgeMinutes: number;
  /** Chỉ xét các lần giữ hàng trong số giờ gần nhất. */
  orphanLookbackHours: number;
  /** Thư mục lưu ảnh sản phẩm tải lên (trong Docker nên là một volume để không mất ảnh khi tạo lại container). */
  uploadDir: string;
  /** Địa chỉ công khai của cửa hàng, dùng làm gốc cho sitemap.xml và robots.txt (không có dấu / ở cuối). */
  publicBaseUrl: string;
  /** Cho Google lập chỉ mục (SEO_INDEX=true). Mặc định false: robots.txt chặn hết, khớp với giao diện build có noindex. */
  seoIndex: boolean;
  /** Mã đo lường công khai cho cửa hàng (gửi xuống trình duyệt): GA4 (G-XXXX) và Meta Pixel ID; null = không gắn. */
  analytics: { ga4Id: string | null; metaPixelId: string | null };
}

type Env = Record<string, string | undefined>;

/** Đọc và kiểm tra biến môi trường. Thiếu hoặc sai thì báo TẤT CẢ lỗi một lượt và dừng khởi động. */
export function loadConfig(env: Env = process.env): AppConfig {
  const problems: string[] = [];

  if (!env.CATALOG_DATABASE_URL) problems.push('Thiếu CATALOG_DATABASE_URL');
  if (!env.RABBITMQ_URL) problems.push('Thiếu RABBITMQ_URL');
  const internalKey = env.INTERNAL_API_KEY ?? '';
  if (internalKey.length < 24) problems.push('INTERNAL_API_KEY phải có ít nhất 24 ký tự');

  const port = Number(env.PORT ?? '3003');
  if (!Number.isInteger(port) || port < 1 || port > 65535) problems.push('PORT phải là số nguyên từ 1 đến 65535');

  const ttl = Number(env.ACCESS_TOKEN_TTL_SECONDS ?? 900);
  if (!Number.isInteger(ttl) || ttl < 60) problems.push('ACCESS_TOKEN_TTL_SECONDS phải là số nguyên từ 60');

  const int = (key: string, def: number, min: number, max: number): number => {
    const n = Number(env[key] ?? def);
    if (!Number.isInteger(n) || n < min || n > max) { problems.push(`${key} phải là số nguyên từ ${min} đến ${max}`); return def; }
    return n;
  };
  const downstreamTimeoutMs = int('DOWNSTREAM_TIMEOUT_MS', 5000, 100, 60_000);
  const downstreamResilience = readResilienceEnv(env, problems);
  // 30 phút: chỉ dọn hàng giữ chỗ mồ côi (cũ hơn 10 phút), quét thưa để database được tự nghỉ.
  const orphanSweepIntervalMs = int('ORPHAN_SWEEP_INTERVAL_MS', 1_800_000, 1_000, 86_400_000);
  const orphanMinAgeMinutes = int('ORPHAN_MIN_AGE_MINUTES', 10, 1, 1_440);
  const orphanLookbackHours = int('ORPHAN_LOOKBACK_HOURS', 24, 1, 720);
  const orderingUrl = (env.ORDERING_URL ?? 'http://localhost:3004/api').replace(/\/+$/, '');
  if (!/^https?:\/\/[^\s]+$/.test(orderingUrl)) problems.push('ORDERING_URL phải là địa chỉ http(s)');

  const publicBaseUrl = (env.PUBLIC_BASE_URL ?? 'http://localhost:8443').replace(/\/+$/, '');
  if (!/^https?:\/\/[^\s]+$/.test(publicBaseUrl)) problems.push('PUBLIC_BASE_URL phải là địa chỉ http(s)');

  const ga4Id = (env.GA4_MEASUREMENT_ID ?? '').trim() || null;
  if (ga4Id && !/^G-[A-Z0-9]{4,20}$/.test(ga4Id)) problems.push('GA4_MEASUREMENT_ID phải có dạng G-XXXXXXX');
  const metaPixelId = (env.META_PIXEL_ID ?? '').trim() || null;
  if (metaPixelId && !/^\d{5,20}$/.test(metaPixelId)) problems.push('META_PIXEL_ID phải là dãy số (Pixel ID trong Events Manager)');

  // Chỉ kiểm tra token nên chỉ cần khóa công khai (khóa riêng nằm ở user service).
  const jwt = readJwtConfig(env, 'verify', ttl, problems);

  if (problems.length) throw new Error(`Cấu hình không hợp lệ:\n - ${problems.join('\n - ')}`);

  return {
    port,
    rabbitUrl: env.RABBITMQ_URL ?? '',
    corsOrigins: (env.CORS_ORIGINS ?? 'http://localhost:5173').split(',').map((s) => s.trim()).filter(Boolean),
    jwt,
    internalApiKey: internalKey,
    eventQueue: env.CATALOG_EVENT_QUEUE ?? 'catalog.stock',
    relayEnabled: env.OUTBOX_RELAY_ENABLED !== 'false',
    orderingUrl, downstreamTimeoutMs, downstreamResilience,
    orphanSweepEnabled: env.ORPHAN_SWEEP_ENABLED !== 'false', orphanSweepIntervalMs, orphanMinAgeMinutes, orphanLookbackHours,
    uploadDir: env.UPLOAD_DIR?.trim() || './uploads',
    publicBaseUrl,
    seoIndex: env.SEO_INDEX === 'true',
    analytics: { ga4Id, metaPixelId },
  };
}
