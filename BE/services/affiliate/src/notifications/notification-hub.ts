import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { CHANGE_PING_DELAY_MS, ChangeHub } from '@phucvi/shared-library/api';

/** Gom các lần ghi liền nhau (một đơn mới kéo theo vài lần ghi) thành một lần báo, chậm nhất sau khoảng này. */
export const PING_DELAY_MS = CHANGE_PING_DELAY_MS;

/**
 * Bộ phát tín hiệu "có thay đổi" cho chuông thông báo (admin, CTV) đang mở luồng SSE (xem ChangeHub).
 * Mọi luồng cùng nghe chung: trình duyệt nhận tín hiệu rồi tự tải lại danh sách qua API thường (đã kiểm quyền).
 */
@Injectable()
export class NotificationHub extends ChangeHub implements OnModuleDestroy {
  onModuleDestroy(): void {
    this.clear();
  }
}
