/** Loại ảnh nhận tải lên: chỉ PNG, JPEG, WebP. Loại được xác định từ BYTE ĐẦU của tệp, không tin tên tệp hay header do client gửi. */
export { detectImageType, IMAGE_MIMES, MAX_IMAGE_BYTES, MIME_BY_EXT, type ImageType } from '@phucvi/shared-library/utils';

/** Tên tệp do hệ thống sinh: UUID + đuôi. Chỉ tên dạng này mới được phục vụ (chặn ../ và tên lạ). */
export const UPLOAD_NAME_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$/;

/** Đường dẫn công khai của ảnh đã tải lên (dùng làm imageUrl của sản phẩm). */
export const UPLOAD_PUBLIC_PREFIX = '/api/public/uploads/';
export const UPLOAD_URL_RE = /^\/api\/public\/uploads\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$/;
