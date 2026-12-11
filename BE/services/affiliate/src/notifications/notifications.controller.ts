import { Controller, Get, Inject, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ParamTypes } from '@phucvi/shared-library/api';
import { Roles } from '@phucvi/shared-library/auth';
import { NotificationHub } from './notification-hub';

/** Số luồng mở cùng lúc tối đa (mỗi tab admin/CTV đang mở một luồng). Quá thì trình duyệt tự quay về hỏi định kỳ. */
export const MAX_STREAMS = 300;
/** Gửi dòng giữ kết nối định kỳ, ngắn hơn thời gian chờ của gateway (PROXY_TIMEOUT_MS, mặc định 30 giây) và của hosting. */
export const HEARTBEAT_MS = 15_000;
/** Đệm đầu luồng: vài proxy (LiteSpeed...) giữ phản hồi lại tới khi đủ vài KB mới gửi đi. */
const PADDING = `:${' '.repeat(2048)}\n\n`;

/** Luồng SSE báo chuông thông báo tải lại (xem NotificationHub). */
@Roles('ADMIN', 'AFFILIATE', 'TEAM')
@Controller('notifications')
export class NotificationsController {
  constructor(@Inject(NotificationHub) private readonly hub: NotificationHub) {}

  @Get('stream') @ParamTypes(Object, Object)
  stream(@Req() req: Request, @Res() res: Response): void {
    if (this.hub.size >= MAX_STREAMS) {
      res.status(503).set('Retry-After', '30').json({ success: false, error: { code: 'SERVICE_UNAVAILABLE', message: 'Quá nhiều kết nối, vui lòng thử lại sau' } });
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    });
    res.write(`${PADDING}retry: 5000\nevent: ready\ndata: {}\n\n`);
    const off = this.hub.subscribe(() => { res.write('event: changed\ndata: {}\n\n'); });
    const beat = setInterval(() => { res.write(': ping\n\n'); }, HEARTBEAT_MS);
    beat.unref?.();
    const close = () => { clearInterval(beat); off(); };
    req.on('close', close);
    res.on('error', close);
  }
}
