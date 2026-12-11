import { Controller, Get, Inject, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { CHANGE_STREAM_HEARTBEAT_MS, openChangeStream, ParamTypes } from '@phucvi/shared-library/api';
import { Roles } from '@phucvi/shared-library/auth';
import { NotificationHub } from './notification-hub';

/** Số luồng mở cùng lúc tối đa (mỗi tab admin/CTV đang mở một luồng). Quá thì trình duyệt tự quay về hỏi định kỳ. */
export const MAX_STREAMS = 300;
export const HEARTBEAT_MS = CHANGE_STREAM_HEARTBEAT_MS;

/** Luồng SSE báo chuông thông báo tải lại (xem NotificationHub). */
@Roles('ADMIN', 'AFFILIATE', 'TEAM')
@Controller('notifications')
export class NotificationsController {
  constructor(@Inject(NotificationHub) private readonly hub: NotificationHub) {}

  @Get('stream') @ParamTypes(Object, Object)
  stream(@Req() req: Request, @Res() res: Response): void {
    openChangeStream(req, res, this.hub, { maxStreams: MAX_STREAMS });
  }
}
