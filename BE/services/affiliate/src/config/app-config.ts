import { readJwtConfig, type JwtConfig } from '@phucvi/shared-library/auth';

export const APP_CONFIG = Symbol('APP_CONFIG');

export interface AppConfig {
  rabbitUrl: string;
  corsOrigins: string[];
  jwt: JwtConfig;
  /** Queue nhận sự kiện đơn hàng để tạo/cập nhật hoa hồng. */
  eventQueue: string;
  /** Tắt relay outbox (dùng khi test hoặc chạy relay ở tiến trình riêng). */
  relayEnabled: boolean;
  /** Thư mục lưu tệp riêng tư (ảnh CCCD của CTV), không phục vụ công khai. Trong Docker là một volume. */
  privateDir: string;
}

type Env = Record<string, string | undefined>;

/** Đọc và kiểm tra biến môi trường. Thiếu hoặc sai thì báo TẤT CẢ lỗi một lượt và dừng khởi động. */
export function loadConfig(env: Env = process.env): AppConfig {
  const problems: string[] = [];

  if (!env.DATABASE_URL) problems.push('Thiếu DATABASE_URL');
  if (!env.RABBITMQ_URL) problems.push('Thiếu RABBITMQ_URL');


  const ttl = Number(env.ACCESS_TOKEN_TTL_SECONDS ?? 900);
  if (!Number.isInteger(ttl) || ttl < 60) problems.push('ACCESS_TOKEN_TTL_SECONDS phải là số nguyên từ 60');


  // Chỉ kiểm tra token nên chỉ cần khóa công khai (khóa riêng nằm ở user service).
  const jwt = readJwtConfig(env, 'verify', ttl, problems);

  if (problems.length) throw new Error(`Cấu hình không hợp lệ:\n - ${problems.join('\n - ')}`);

  return {
    rabbitUrl: env.RABBITMQ_URL ?? '',
    corsOrigins: (env.CORS_ORIGINS ?? 'http://localhost:5173').split(',').map((s) => s.trim()).filter(Boolean),
    jwt,
    eventQueue: env.AFFILIATE_EVENT_QUEUE ?? 'affiliate.commission',
    relayEnabled: env.OUTBOX_RELAY_ENABLED !== 'false',
    privateDir: env.PRIVATE_DIR?.trim() || './private-uploads',
  };
}
