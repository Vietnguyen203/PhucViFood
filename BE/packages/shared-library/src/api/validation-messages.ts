/**
 * Đổi câu báo lỗi mặc định (tiếng Anh) của class-validator sang tiếng Việt theo tên ràng buộc.
 * Câu tự viết trong DTO (có `message`, đã là tiếng Việt) giữ nguyên. Số trong câu gốc (độ dài, giới hạn) được giữ lại.
 */
const nums = (m: string) => m.match(/-?\d+(\.\d+)?/g) ?? [];

const VI: Record<string, (m: string) => string> = {
  isDefined: () => 'thiếu trường này',
  isNotEmpty: () => 'không được để trống',
  isString: () => 'phải là chuỗi ký tự',
  isInt: () => 'phải là số nguyên',
  isNumber: () => 'phải là số',
  isPositive: () => 'phải là số dương',
  isBoolean: () => 'phải là đúng hoặc sai (true/false)',
  isEmail: () => 'email không hợp lệ',
  isUrl: () => 'đường dẫn không hợp lệ',
  isUuid: () => 'mã không hợp lệ',
  isIn: () => 'giá trị không nằm trong danh sách cho phép',
  isEnum: () => 'giá trị không nằm trong danh sách cho phép',
  isArray: () => 'phải là danh sách',
  isObject: () => 'phải là một đối tượng',
  nestedValidation: () => 'dữ liệu không hợp lệ',
  isDateString: () => 'ngày giờ không hợp lệ',
  isIso8601: () => 'ngày giờ không hợp lệ',
  matches: () => 'không đúng định dạng',
  maxLength: (m) => `tối đa ${nums(m)[0]} ký tự`,
  minLength: (m) => `tối thiểu ${nums(m)[0]} ký tự`,
  isLength: (m) => (/shorter/.test(m) ? `tối đa ${nums(m)[0]} ký tự` : `tối thiểu ${nums(m)[0]} ký tự`),
  min: (m) => `không được nhỏ hơn ${nums(m)[0]}`,
  max: (m) => `không được lớn hơn ${nums(m)[0]}`,
  arrayNotEmpty: () => 'cần ít nhất 1 mục',
  arrayMinSize: (m) => `cần ít nhất ${nums(m)[0]} mục`,
  arrayMaxSize: (m) => `tối đa ${nums(m)[0]} mục`,
  arrayUnique: () => 'các mục không được trùng nhau',
  whitelistValidation: () => 'trường này không được phép gửi',
};

/** Câu mặc định của class-validator chỉ có ký tự ASCII; câu tự viết tiếng Việt có dấu thì không đổi. */
export function toVietnameseMessage(constraint: string, message: string): string {
  if (!/^[\x20-\x7e]*$/.test(message)) return message;
  return VI[constraint]?.(message) ?? message;
}
