import { CallHandler, ExecutionContext, Inject, Injectable, NestInterceptor } from '@nestjs/common';
import type { Request } from 'express';
import { tap, type Observable } from 'rxjs';
import { NotificationHub } from './notification-hub';

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Sau mỗi yêu cầu ghi thành công (CTV đăng ký, gửi yêu cầu rút tiền; admin duyệt, chi trả...) thì báo chuông tải lại.
 * Handler xong nghĩa là transaction đã commit, nên trình duyệt tải lại sẽ thấy dữ liệu mới.
 */
@Injectable()
export class NotifyOnWriteInterceptor implements NestInterceptor {
  constructor(@Inject(NotificationHub) private readonly hub: NotificationHub) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const method = context.switchToHttp().getRequest<Request>().method;
    if (READ_METHODS.has(method)) return next.handle();
    return next.handle().pipe(tap({ complete: () => this.hub.ping() }));
  }
}
