import { createReadStream } from 'node:fs';
import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import { Inject, Injectable } from '@nestjs/common';
import { AppException } from '@phucvi/shared-library/api';
import { detectImageType, IMAGE_MIMES, MAX_IMAGE_BYTES, MIME_BY_EXT } from '@phucvi/shared-library/utils';
import type { Request } from 'express';
import { APP_CONFIG, AppConfig } from '../config/app-config';

export type IdCardSide = 'front' | 'back';
export const ID_CARD_SIDES: readonly IdCardSide[] = ['front', 'back'];
export const SIDE_LABEL: Record<IdCardSide, string> = { front: 'mặt trước', back: 'mặt sau' };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function parseSide(raw: string): IdCardSide {
  if (raw !== 'front' && raw !== 'back') throw AppException.notFound('Không có ảnh này');
  return raw;
}

async function readLimited(req: Readable, max: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = chunk as Buffer;
    size += buf.length;
    if (size > max) throw AppException.validation([{ field: 'body', messages: [`Ảnh quá lớn, tối đa ${Math.floor(max / 1024)} KB`] }]);
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

/**
 * Ảnh CCCD của CTV: dữ liệu nhạy cảm nên lưu ở thư mục riêng (PRIVATE_DIR), KHÔNG có đường dẫn công khai.
 * Mỗi tài khoản một thư mục theo userId (do hệ thống cấp, không lấy từ người dùng), mỗi mặt một tệp; tải lại thì thay tệp cũ.
 * Chỉ chính CTV đó và ADMIN xem được (qua API có đăng nhập).
 */
@Injectable()
export class IdCardService {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  private folder(userId: string): string {
    if (!UUID_RE.test(userId)) throw AppException.notFound('Không có ảnh này');
    return join(this.config.privateDir, 'id-cards', userId);
  }

  private async find(userId: string, side: IdCardSide): Promise<string | null> {
    try {
      const names = await readdir(this.folder(userId));
      return names.find((n) => n.startsWith(`${side}.`)) ?? null;
    } catch {
      return null;
    }
  }

  /** Nhận ảnh thô (PNG, JPEG, WebP) trong thân yêu cầu, kiểm tra theo byte đầu, lưu thay ảnh cũ cùng mặt. Trả tên tệp. */
  async save(userId: string, side: IdCardSide, req: Request): Promise<string> {
    const declared = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
    if (!(IMAGE_MIMES as readonly string[]).includes(declared)) throw AppException.validation([{ field: 'content-type', messages: ['Chỉ nhận ảnh PNG, JPEG hoặc WebP'] }]);
    const length = Number(req.headers['content-length']);
    if (Number.isFinite(length) && length > MAX_IMAGE_BYTES) throw AppException.validation([{ field: 'body', messages: [`Ảnh quá lớn, tối đa ${Math.floor(MAX_IMAGE_BYTES / 1024)} KB`] }]);
    const body = await readLimited(req, MAX_IMAGE_BYTES);
    if (body.length === 0) throw AppException.validation([{ field: 'body', messages: ['Chưa có dữ liệu ảnh'] }]);
    const type = detectImageType(body);
    if (!type || type.mime !== declared) throw AppException.validation([{ field: 'body', messages: ['Tệp không phải ảnh hợp lệ (PNG, JPEG hoặc WebP)'] }]);

    const dir = this.folder(userId);
    await mkdir(dir, { recursive: true });
    const old = await this.find(userId, side);
    const name = `${side}.${type.ext}`;
    await writeFile(join(dir, name), body, { mode: 0o600 });
    if (old && old !== name) await rm(join(dir, old), { force: true });
    return name;
  }

  /** Tên tệp ảnh đã tải của một mặt (null nếu chưa có). */
  fileName(userId: string, side: IdCardSide): Promise<string | null> {
    return this.find(userId, side);
  }

  async has(userId: string, side: IdCardSide): Promise<boolean> {
    return (await this.find(userId, side)) !== null;
  }

  /** Mở ảnh để trả về cho người được phép xem; chưa có thì 404. */
  async open(userId: string, side: IdCardSide): Promise<{ stream: Readable; size: number; contentType: string }> {
    const name = await this.find(userId, side);
    if (!name) throw AppException.notFound(`Chưa có ảnh CCCD ${SIDE_LABEL[side]}`);
    const file = join(this.folder(userId), name);
    const info = await stat(file);
    return { stream: createReadStream(file), size: info.size, contentType: MIME_BY_EXT[name.split('.').pop()!] };
  }
}
