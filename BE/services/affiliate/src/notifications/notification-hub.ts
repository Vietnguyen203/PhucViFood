import { Injectable, OnModuleDestroy } from '@nestjs/common';

/** Gom các lần ghi liền nhau (một đơn mới kéo theo vài lần ghi) thành một lần báo, chậm nhất sau khoảng này. */
export const PING_DELAY_MS = 500;

/**
 * Bộ phát tín hiệu "có thay đổi" cho chuông thông báo (admin, CTV) đang mở luồng SSE.
 * Chỉ báo là có thay đổi, không kèm dữ liệu: trình duyệt nhận tín hiệu rồi tự tải lại danh sách qua API thường (đã kiểm quyền),
 * nên luồng không làm lộ dữ liệu của ai cho ai. Chạy trong bộ nhớ của tiến trình service affiliate.
 */
@Injectable()
export class NotificationHub implements OnModuleDestroy {
  /** Đổi được trong test. */
  delayMs = PING_DELAY_MS;
  private readonly listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;

  /** Số luồng đang mở. */
  get size(): number {
    return this.listeners.size;
  }

  /** Đăng ký nhận tín hiệu; trả hàm hủy đăng ký. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  /** Báo có thay đổi. Gọi nhiều lần trong khoảng delayMs thì chỉ báo một lần. */
  ping(): void {
    if (this.timer || this.listeners.size === 0) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      for (const listener of [...this.listeners]) {
        try { listener(); } catch { /* một luồng hỏng không ảnh hưởng luồng khác */ }
      }
    }, this.delayMs);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.listeners.clear();
  }
}
