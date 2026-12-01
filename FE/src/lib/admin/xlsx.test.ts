import { describe, expect, it } from 'vitest';
import { exportFileName, fetchAllPages, fmtVnDateTime, safeCell, toCellValue } from './xlsx';

describe('ô an toàn', () => {
  it('chặn công thức Excel ở đầu ô', () => {
    for (const v of ['=1+1', '+84 abc', '-2', '@SUM(A1)', '\tx']) expect(safeCell(v).startsWith("'"), v).toBe(true);
  });
  it('chữ thường giữ nguyên', () => {
    expect(safeCell('Nguyễn Văn A')).toBe('Nguyễn Văn A');
    expect(safeCell('PV-261201-ABCD')).toBe('PV-261201-ABCD');
  });
});

describe('giá trị ô theo kiểu cột', () => {
  it('tiền và số giữ là số', () => {
    expect(toCellValue('money', 150_000)).toBe(150_000);
    expect(toCellValue('int', '12')).toBe(12);
    expect(toCellValue('money', 'abc')).toBe('');
  });
  it('ngày đổi sang giờ Việt Nam', () => {
    expect(toCellValue('datetime', '2026-12-01T03:30:00Z')).toBe('2026-12-01 10:30');
    expect(toCellValue('datetime', 'sai')).toBe('');
  });
  it('trống thì rỗng, chữ được làm an toàn', () => {
    expect(toCellValue('text', null)).toBe('');
    expect(toCellValue('text', undefined)).toBe('');
    expect(toCellValue('text', '=HYPERLINK("x")')).toBe('\'=HYPERLINK("x")');
    expect(toCellValue('text', 42)).toBe('42');
  });
});

describe('tên file và giờ', () => {
  it('tên file theo giờ Việt Nam', () => {
    expect(exportFileName('don-hang', new Date('2026-12-01T17:05:00Z'))).toBe('don-hang-202612020005.xlsx');
  });
  it('ngày lạ thì rỗng', () => {
    expect(fmtVnDateTime(null)).toBe('');
    expect(fmtVnDateTime(123)).toBe('');
  });
});

describe('lấy hết các trang', () => {
  const pager = (total: number) => async (page: number, pageSize: number) => {
    const start = (page - 1) * pageSize;
    const items = Array.from({ length: Math.max(0, Math.min(pageSize, total - start)) }, (_, i) => start + i);
    return { items, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
  };
  it('gộp đủ mọi trang theo thứ tự', async () => {
    const { rows, truncated } = await fetchAllPages(pager(250));
    expect(rows).toHaveLength(250);
    expect(rows[0]).toBe(0);
    expect(rows[249]).toBe(249);
    expect(truncated).toBe(false);
  });
  it('rỗng thì một lần gọi, không lỗi', async () => {
    expect(await fetchAllPages(pager(0))).toEqual({ rows: [], truncated: false });
  });
  it('vượt giới hạn thì cắt và báo bị cắt', async () => {
    const { rows, truncated } = await fetchAllPages(pager(350), 200);
    expect(rows).toHaveLength(200);
    expect(truncated).toBe(true);
  });
  it('đúng bằng giới hạn thì không báo cắt', async () => {
    const { rows, truncated } = await fetchAllPages(pager(200), 200);
    expect(rows).toHaveLength(200);
    expect(truncated).toBe(false);
  });
});
