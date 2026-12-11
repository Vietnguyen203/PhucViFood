import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { NotificationHub } from './notification-hub';
import { NotificationsController } from './notifications.controller';
import { NotifyOnWriteInterceptor } from './notify-on-write.interceptor';

/** Chuông thông báo theo thời gian thực (SSE). Global để consumer sự kiện đơn hàng cũng báo được. */
@Global()
@Module({
  controllers: [NotificationsController],
  providers: [NotificationHub, { provide: APP_INTERCEPTOR, useClass: NotifyOnWriteInterceptor }],
  exports: [NotificationHub],
})
export class NotificationsModule {}
