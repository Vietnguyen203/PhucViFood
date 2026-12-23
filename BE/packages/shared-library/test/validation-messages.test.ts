import { describe, expect, it } from 'vitest';
import { toVietnameseMessage } from '../src/api/validation-messages';
import { ValidationError } from 'class-validator';
import { flattenValidationErrors } from '../src/api/setup';

describe('câu lỗi kiểm tra dữ liệu tiếng Việt', () => {
  it('đổi câu mặc định của class-validator, giữ số giới hạn', () => {
    expect(toVietnameseMessage('isEmail', 'email must be an email')).toBe('email không hợp lệ');
    expect(toVietnameseMessage('maxLength', 'email must be shorter than or equal to 254 characters')).toBe('tối đa 254 ký tự');
    expect(toVietnameseMessage('isLength', 'title must be longer than or equal to 1 characters')).toBe('tối thiểu 1 ký tự');
    expect(toVietnameseMessage('isLength', 'title must be shorter than or equal to 200 characters')).toBe('tối đa 200 ký tự');
    expect(toVietnameseMessage('min', 'quantity must not be less than 1')).toBe('không được nhỏ hơn 1');
    expect(toVietnameseMessage('whitelistValidation', 'property role should not exist')).toBe('trường này không được phép gửi');
  });

  it('câu tự viết tiếng Việt và ràng buộc lạ giữ nguyên', () => {
    expect(toVietnameseMessage('matches', 'số CCCD gồm 12 chữ số')).toBe('số CCCD gồm 12 chữ số');
    expect(toVietnameseMessage('isVnPhone', 'số điện thoại Việt Nam không hợp lệ')).toBe('số điện thoại Việt Nam không hợp lệ');
    expect(toVietnameseMessage('someCustom', 'some english text')).toBe('some english text');
  });
});

describe('bỏ trống trường bắt buộc', () => {
  const err = (value: unknown, constraints: Record<string, string>) => [Object.assign(new ValidationError(), { property: 'email', value, constraints })];
  const c = { isNotEmpty: 'vui lòng nhập email', isEmail: 'email must be an email', maxLength: 'email must be shorter than or equal to 254 characters' };

  it('giá trị rỗng: chỉ báo câu "thiếu"', () => {
    expect(flattenValidationErrors(err(undefined, c))).toEqual([{ field: 'email', messages: ['vui lòng nhập email'] }]);
    expect(flattenValidationErrors(err('', c))).toEqual([{ field: 'email', messages: ['vui lòng nhập email'] }]);
  });

  it('có giá trị sai: báo đủ các lỗi định dạng', () => {
    expect(flattenValidationErrors(err('abc', { isEmail: c.isEmail }))).toEqual([{ field: 'email', messages: ['email không hợp lệ'] }]);
  });
});
