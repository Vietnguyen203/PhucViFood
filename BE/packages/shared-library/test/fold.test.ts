import { describe, expect, it } from 'vitest';
import { parseListQuery } from '../src/crud';
import { foldVietnamese, searchTokens } from '../src/utils';

describe('bỏ dấu tiếng Việt', () => {
  it('bỏ mọi dấu thanh, mũ, móc, trăng và đổi đ thành d', () => {
    expect(foldVietnamese('Bò Xuyên Tiêu')).toBe('bo xuyen tieu');
    expect(foldVietnamese('Đặc sản Việt, nước mắm Phú Quốc')).toBe('dac san viet, nuoc mam phu quoc');
    expect(foldVietnamese('ƯỚC MƠ ĐẸP')).toBe('uoc mo dep');
  });
  it('chữ không dấu và số giữ nguyên', () => {
    expect(foldVietnamese('Khô cá lóc 500g')).toBe('kho ca loc 500g');
    expect(foldVietnamese('abc 123 - IT-01')).toBe('abc 123 - it-01');
  });
  it('dạng tổ hợp (NFD) và dựng sẵn (NFC) cho cùng kết quả', () => {
    expect(foldVietnamese('Bò'.normalize('NFD'))).toBe(foldVietnamese('Bò'.normalize('NFC')));
  });
});

describe('tách từ tìm kiếm', () => {
  it('bỏ dấu, tách từ, bỏ khoảng trắng thừa', () => {
    expect(searchTokens('  Xuyên   Tiêu ')).toEqual(['xuyen', 'tieu']);
    expect(searchTokens('')).toEqual([]);
    expect(searchTokens('   ')).toEqual([]);
  });
  it('giới hạn số từ', () => {
    expect(searchTokens('a b c d e f g h i j', 8)).toHaveLength(8);
  });
});

describe('?q= với cột đã bỏ dấu', () => {
  const config = { sortableFields: ['name'], defaultSort: 'name', foldedSearchField: 'searchText', searchableFields: ['name'] };
  it('mỗi từ là một điều kiện chứa, đã bỏ dấu, gộp bằng AND', () => {
    const args = parseListQuery({ q: 'Bò xuyên' }, config);
    expect(args.where).toEqual({ AND: [{ AND: [{ searchText: { contains: 'bo' } }, { searchText: { contains: 'xuyen' } }] }] });
  });
  it('không có q thì không thêm điều kiện tìm kiếm', () => {
    expect(parseListQuery({}, config).where).toEqual({});
  });
  it('không cấu hình cột bỏ dấu thì giữ cách tìm cũ', () => {
    const args = parseListQuery({ q: 'Bò' }, { sortableFields: ['name'], defaultSort: 'name', searchableFields: ['name'] });
    // MariaDB (utf8mb4_unicode_ci) vốn không phân biệt hoa thường nên không cần mode: 'insensitive'.
    expect(args.where).toEqual({ AND: [{ OR: [{ name: { contains: 'Bò' } }] }] });
  });
});
