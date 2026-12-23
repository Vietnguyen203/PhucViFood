import { INestApplication, Type, ValidationError, ValidationPipe } from '@nestjs/common';
import { toVietnameseMessage } from './validation-messages';
import { AllExceptionsFilter } from './all-exceptions.filter';
import { AppException } from './errors';
import { requestIdMiddleware } from './request-id';
import { ResponseInterceptor } from './response.interceptor';

/** Gom lỗi class-validator (có lồng nhau) thành danh sách { field, messages }. */
const REQUIRED = ['isDefined', 'isNotEmpty'];

/** Bỏ trống trường bắt buộc thì chỉ báo "thiếu", không kèm các lỗi định dạng, độ dài vô nghĩa với giá trị rỗng. */
function messagesOf(e: ValidationError): string[] {
  const entries = Object.entries(e.constraints!);
  const empty = e.value === undefined || e.value === null || e.value === '';
  const required = empty ? entries.find(([k]) => REQUIRED.includes(k)) : undefined;
  return (required ? [required] : entries).map(([k, m]) => toVietnameseMessage(k, m));
}

export function flattenValidationErrors(errors: ValidationError[], parent = ''): Array<{ field: string; messages: string[] }> {
  return errors.flatMap((e) => {
    const field = parent ? `${parent}.${e.property}` : e.property;
    const own = e.constraints ? [{ field, messages: messagesOf(e) }] : [];
    return [...own, ...flattenValidationErrors(e.children ?? [], field)];
  });
}

export function createValidationPipe(options: { expectedType?: Type<unknown>; skipMissingProperties?: boolean } = {}): ValidationPipe {
  return new ValidationPipe({
    whitelist: true, // bỏ trường lạ
    forbidNonWhitelisted: true, // và báo lỗi thay vì lờ đi
    transform: true,
    expectedType: options.expectedType,
    skipMissingProperties: options.skipMissingProperties ?? false,
    exceptionFactory: (errors) => AppException.validation(flattenValidationErrors(errors)),
  });
}

export interface SetupAppOptions {
  /** Tiền tố đường dẫn, vd "api". */
  globalPrefix?: string;
}

/** Cấu hình chuẩn cho mọi service NestJS: request id, validate, phong bì phản hồi, bắt lỗi thống nhất. */
export function setupApp(app: INestApplication, options: SetupAppOptions = {}): void {
  app.use(requestIdMiddleware);
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalInterceptors(new ResponseInterceptor());
  app.enableShutdownHooks();
  if (options.globalPrefix) app.setGlobalPrefix(options.globalPrefix);
}
