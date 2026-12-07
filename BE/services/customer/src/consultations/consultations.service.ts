import { Inject, Injectable } from '@nestjs/common';
import { AppException, PageResult } from '@phucvi/shared-library/api';
import { ConsultationStatusCode, ConsultationStatusCodec } from '@phucvi/shared-library/contracts';
import { parseListQuery, type ListConfig } from '@phucvi/shared-library/crud';
import { normalizeVnPhone } from '@phucvi/shared-library/utils';
import type { ConsultationRequest, Prisma } from '../../generated/client';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateConsultationDto, UpdateConsultationDto } from './dto';

/** Cùng một SĐT gửi lại trong khoảng này khi yêu cầu trước còn chờ gọi thì không tạo thêm dòng (tránh trùng, chống bấm nhiều lần). */
export const DUPLICATE_WINDOW_MS = 24 * 60 * 60 * 1000;

const LIST_CONFIG: ListConfig = {
  sortableFields: ['createdAt', 'handledAt'],
  defaultSort: '-createdAt',
  filterableFields: { status: { codec: ConsultationStatusCodec }, createdAt: 'date' },
};

export interface ConsultationView {
  id: string; phone: string; note: string | null; sourcePath: string | null; status: string;
  adminNote: string | null; handledBy: string | null; handledAt: Date | null; createdAt: Date;
}

const toView = (r: ConsultationRequest): ConsultationView => ({
  id: r.id, phone: r.phone, note: r.note, sourcePath: r.sourcePath, status: ConsultationStatusCodec.toName(r.status),
  adminNote: r.adminNote, handledBy: r.handledBy, handledAt: r.handledAt, createdAt: r.createdAt,
});

@Injectable()
export class ConsultationsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** Khách gửi SĐT. Trả về tối thiểu (không lộ dữ liệu); gửi trùng trong 24 giờ khi yêu cầu trước còn chờ thì coi như đã nhận. */
  async create(dto: CreateConsultationDto, now = new Date()): Promise<{ received: true }> {
    const phone = normalizeVnPhone(dto.phone);
    if (!phone) throw AppException.validation([{ field: 'phone', messages: ['số điện thoại Việt Nam không hợp lệ'] }]);
    const recent = await this.prisma.consultationRequest.findFirst({
      where: { phone, status: ConsultationStatusCode.NEW, createdAt: { gte: new Date(now.getTime() - DUPLICATE_WINDOW_MS) } },
      select: { id: true },
    });
    if (!recent) {
      await this.prisma.consultationRequest.create({
        data: { phone, note: dto.note || null, sourcePath: dto.sourcePath || null, status: ConsultationStatusCode.NEW },
      });
    }
    return { received: true };
  }

  /** Danh sách cho admin. Tham số: page, pageSize, sort, filter[status] (NEW, CONTACTED, SPAM), q (một phần SĐT). */
  async list(query: Record<string, unknown>): Promise<PageResult<ConsultationView>> {
    const { q, ...rest } = query;
    const digits = typeof q === 'string' ? q.replace(/\D/g, '') : '';
    // SĐT lưu dạng +84xxxxxxxxx: bỏ số 0 đầu khi khách gõ 0912... để vẫn khớp.
    const search: Prisma.ConsultationRequestWhereInput | undefined = digits ? { phone: { contains: digits.replace(/^0/, '') } } : undefined;
    const args = parseListQuery(rest, { ...LIST_CONFIG, baseWhere: search });
    const where = args.where as Prisma.ConsultationRequestWhereInput;
    const [rows, total] = await Promise.all([
      this.prisma.consultationRequest.findMany({ where, orderBy: args.orderBy as Prisma.ConsultationRequestOrderByWithRelationInput[], skip: args.skip, take: args.take }),
      this.prisma.consultationRequest.count({ where }),
    ]);
    return new PageResult(rows.map(toView), total, args.page, args.pageSize);
  }

  /** Số yêu cầu đang chờ gọi (cho chuông và bảng tổng quan admin). */
  async pendingCount(): Promise<{ count: number }> {
    return { count: await this.prisma.consultationRequest.count({ where: { status: ConsultationStatusCode.NEW } }) };
  }

  async update(id: string, dto: UpdateConsultationDto, adminId: string): Promise<ConsultationView> {
    const found = await this.prisma.consultationRequest.findUnique({ where: { id } });
    if (!found) throw AppException.notFound('Không tìm thấy yêu cầu tư vấn');
    const data: Prisma.ConsultationRequestUpdateInput = { handledBy: adminId, handledAt: new Date() };
    if (dto.status !== undefined) data.status = ConsultationStatusCodec.toCode(dto.status as never);
    if (dto.adminNote !== undefined) data.adminNote = dto.adminNote || null;
    return toView(await this.prisma.consultationRequest.update({ where: { id }, data }));
  }
}
