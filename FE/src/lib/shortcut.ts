import { api } from './api';

/** Ô tròn lối tắt như khách thấy ở trang chủ. */
export interface PublicShortcut { id: string; title: string; imageUrl: string; linkUrl: string | null }

/** Màn hình từ cỡ này trở xuống dùng bộ ô cho điện thoại (cùng mốc với giao diện điện thoại ở home.css). */
export const MOBILE_QUERY = '(max-width: 760px)';

/** Bộ ô theo thiết bị: MOBILE là bộ riêng cho điện thoại (máy chủ trả bộ máy tính nếu chưa có bộ điện thoại). */
export async function fetchShortcuts(device: 'DESKTOP' | 'MOBILE', signal?: AbortSignal): Promise<PublicShortcut[]> {
  return (await api<PublicShortcut[]>(`/public/shortcuts?device=${device}`, { signal })).data;
}
