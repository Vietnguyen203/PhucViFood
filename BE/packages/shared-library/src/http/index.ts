/**
 * Lỗi khi gọi module khác qua cổng (xem ports/index.ts, `callPort`): giữ mã HTTP và mã lỗi của module kia
 * để nơi gọi quyết định (404 thành null, 409/422 báo lại cho khách, còn lại coi như module kia đang lỗi).
 */
export class DownstreamError extends Error {
  constructor(
    readonly service: string,
    readonly status: number,
    readonly code: string | null,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'DownstreamError';
  }
}
