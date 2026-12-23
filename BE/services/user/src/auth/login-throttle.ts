/** Số cặp (email, IP) tối đa giữ trong bộ nhớ; đầy thì bỏ cặp cũ nhất để không bị làm tràn bộ nhớ bằng nhiều IP giả. */
const MAX_KEYS = 100_000;

interface Entry { failures: number; lockedUntil: number; expiresAt: number }

/**
 * Khóa đăng nhập tạm sau nhiều lần sai mật khẩu, tính theo CẶP (email, IP) chứ không theo cả tài khoản:
 * người lạ gõ sai email của admin chỉ khóa chính máy họ, admin đăng nhập từ máy khác vẫn được.
 * Email không có tài khoản cũng bị đếm như thường để không lộ email nào đã đăng ký.
 * shortcut: lưu trong bộ nhớ một tiến trình (khởi động lại thì xóa hết đếm); chạy nhiều tiến trình thì chuyển sang bảng database.
 */
export class LoginThrottle {
  private readonly entries = new Map<string, Entry>();

  constructor(
    private readonly maxFailures: number,
    private readonly lockMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  private key(email: string, ip: string | undefined): string {
    return `${email.toLowerCase()}|${ip ?? 'unknown'}`;
  }

  private live(key: string): Entry | undefined {
    const e = this.entries.get(key);
    if (e && e.expiresAt <= this.now()) { this.entries.delete(key); return undefined; }
    return e;
  }

  isLocked(email: string, ip: string | undefined): boolean {
    return (this.live(this.key(email, ip))?.lockedUntil ?? 0) > this.now();
  }

  /** Ghi một lần sai; đủ `maxFailures` lần (trong cửa sổ `lockMs` tính từ lần sai gần nhất) thì khóa `lockMs`. */
  fail(email: string, ip: string | undefined): void {
    const key = this.key(email, ip);
    const t = this.now();
    const e = this.live(key) ?? { failures: 0, lockedUntil: 0, expiresAt: 0 };
    e.failures += 1;
    if (e.failures >= this.maxFailures) { e.failures = 0; e.lockedUntil = t + this.lockMs; }
    e.expiresAt = Math.max(e.lockedUntil, t + this.lockMs);
    this.entries.delete(key); // đưa về cuối Map: cặp cũ nhất luôn đứng đầu
    if (this.entries.size >= MAX_KEYS) this.entries.delete(this.entries.keys().next().value!);
    this.entries.set(key, e);
  }

  /** Đăng nhập đúng từ máy này: xóa đếm của cặp này. */
  succeed(email: string, ip: string | undefined): void {
    this.entries.delete(this.key(email, ip));
  }

  /** Đổi hoặc đặt lại mật khẩu: gỡ mọi khóa của email này trên mọi máy. */
  clearEmail(email: string): void {
    const prefix = `${email.toLowerCase()}|`;
    for (const key of this.entries.keys()) if (key.startsWith(prefix)) this.entries.delete(key);
  }
}
