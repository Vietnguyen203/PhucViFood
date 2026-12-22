export interface RateLimitConfig {
  enabled: boolean;
  /** Mọi yêu cầu của một IP, mỗi phút. */
  globalPerMin: number;
  /** Đăng nhập, đăng ký, làm mới token. */
  authPerMin: number;
  /** API công khai ghi dữ liệu: tracking, click giới thiệu, tạo đơn. */
  publicWritePerMin: number;
  /** Tra cứu, hủy, xác nhận đơn bằng mã đơn (chống dò mã). */
  lookupPerMin: number;
}

export interface AppConfig {
  port: number;
  corsOrigins: string[];
  /** Số proxy tin cậy đứng trước gateway (vd Caddy = 1). 0 = dùng địa chỉ kết nối trực tiếp. */
  trustProxyHops: number;
  rateLimit: RateLimitConfig;
}

/** Đọc và kiểm tra cấu hình; gom mọi lỗi một lượt để sửa .env một lần. */
export function loadConfig(env: Record<string, string | undefined> = process.env): AppConfig {
  const problems: string[] = [];
  const int = (name: string, def: number, min: number, max: number): number => {
    const n = Number(env[name] ?? def);
    if (!Number.isInteger(n) || n < min || n > max) {
      problems.push(`${name} phải là số nguyên từ ${min} đến ${max}`);
      return def;
    }
    return n;
  };

  const config: AppConfig = {
    // Biến riêng GATEWAY_PORT (không dùng PORT chung của .env).
    port: int('GATEWAY_PORT', 3000, 1, 65535),
    corsOrigins: (env.CORS_ORIGINS ?? 'http://localhost:5173').split(',').map((s) => s.trim()).filter(Boolean),
    trustProxyHops: int('TRUST_PROXY_HOPS', 0, 0, 10),
    rateLimit: {
      enabled: env.RATE_LIMIT_ENABLED !== 'false',
      globalPerMin: int('RATE_LIMIT_PER_MIN', 300, 1, 100_000),
      authPerMin: int('RATE_LIMIT_AUTH_PER_MIN', 20, 1, 100_000),
      publicWritePerMin: int('RATE_LIMIT_PUBLIC_WRITE_PER_MIN', 30, 1, 100_000),
      lookupPerMin: int('RATE_LIMIT_LOOKUP_PER_MIN', 30, 1, 100_000),
    },
  };

  if (problems.length) throw new Error(`Cấu hình gateway không hợp lệ:\n- ${problems.join('\n- ')}`);
  return config;
}
