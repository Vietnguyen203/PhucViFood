import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ChangeHub } from '@phucvi/shared-library/api';

/** Số luồng của khách mở cùng lúc tối đa (mỗi tab đang mở một luồng). Quá thì trình duyệt tự quay về hỏi định kỳ. */
export const MAX_CUSTOMER_STREAMS = 300;

/**
 * Báo chuông của khách đã đăng nhập tải lại khi đơn của chính họ đổi (trạng thái, thanh toán).
 * Mỗi khách nghe theo id tài khoản của mình (đơn khách vãng lai không có tài khoản thì không ai nghe). Xem ChangeHub.
 */
@Injectable()
export class CustomerOrderHub extends ChangeHub implements OnModuleDestroy {
  onModuleDestroy(): void {
    this.clear();
  }
}
