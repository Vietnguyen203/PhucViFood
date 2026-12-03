import { useCallback, useEffect, useRef, useState } from "react";
import { onContentChange } from "./contentVersion";

export interface AsyncState<T> {
  data: T | undefined;
  loading: boolean;
  error: unknown;
  reload: () => void;
}

export interface AsyncOptions {
  /** Tự tải lại ngầm sau mỗi khoảng này (ms) khi tab đang mở; bỏ trống = không tự tải định kỳ. */
  refreshMs?: number;
  /** Tải lại ngầm khi người dùng quay lại tab/cửa sổ (mặc định bật). */
  revalidateOnFocus?: boolean;
  /** Tải lại ngầm ngay khi nội dung cửa hàng đổi trên máy chủ (xem contentVersion.ts). */
  live?: boolean;
}

/**
 * Nội dung cửa hàng (bài viết, sản phẩm, banner...): tải lại ngay khi máy chủ báo nội dung đổi (hỏi mỗi 8 giây), khi quay lại
 * tab, và dự phòng 5 phút một lần (vd bài hẹn giờ đăng). Khách không phải F5.
 */
export const LIVE: AsyncOptions = { live: true, refreshMs: 300_000 };

/** Hai lần tải lại ngầm do quay lại tab cách nhau ít nhất chừng này, tránh gọi dồn khi chuyển tab liên tục. */
const FOCUS_MIN_GAP_MS = 10_000;

/**
 * Tải dữ liệu khi component hiện và mỗi khi `deps` đổi. Tự hủy yêu cầu cũ (đổi bộ lọc, chuyển trang) và không cập nhật state
 * sau khi component đã gỡ. `fn` nhận AbortSignal để truyền cho lớp API.
 *
 * Giữ dữ liệu luôn mới mà không phải F5: tải lại ngầm khi quay lại tab và (nếu đặt `refreshMs`) theo chu kỳ. Lần tải ngầm
 * không bật trạng thái "đang tải" và lỗi tạm thời không xóa dữ liệu đang hiện.
 */
export function useAsync<T>(fn: (signal: AbortSignal) => Promise<T>, deps: unknown[], options: AsyncOptions = {}): AsyncState<T> {
  const [state, setState] = useState<{ data: T | undefined; loading: boolean; error: unknown }>({ data: undefined, loading: true, error: undefined });
  const [tick, setTick] = useState(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const { refreshMs, revalidateOnFocus = true, live = false } = options;

  useEffect(() => {
    const controller = new AbortController();
    setState((s) => ({ ...s, loading: true, error: undefined }));
    fnRef.current(controller.signal).then(
      (data) => { if (!controller.signal.aborted) setState({ data, loading: false, error: undefined }); },
      (error) => { if (!controller.signal.aborted) setState({ data: undefined, loading: false, error }); },
    );
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  // Tải lại ngầm: chỉ thay dữ liệu khi thành công.
  useEffect(() => {
    if (!refreshMs && !revalidateOnFocus && !live) return;
    let current: AbortController | null = null;
    let last = Date.now();
    const silent = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      current?.abort();
      const controller = new AbortController();
      current = controller;
      last = Date.now();
      fnRef.current(controller.signal).then(
        (data) => { if (!controller.signal.aborted) setState({ data, loading: false, error: undefined }); },
        () => { /* lỗi tạm thời khi tải ngầm: giữ dữ liệu đang hiện, lần sau thử lại */ },
      );
    };
    const onFocus = () => { if (Date.now() - last >= FOCUS_MIN_GAP_MS) silent(); };
    const timer = refreshMs ? window.setInterval(silent, refreshMs) : undefined;
    const unsubscribe = live ? onContentChange(silent) : undefined;
    if (revalidateOnFocus) {
      window.addEventListener("focus", onFocus);
      document.addEventListener("visibilitychange", onFocus);
    }
    return () => {
      current?.abort();
      if (timer) window.clearInterval(timer);
      unsubscribe?.();
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, refreshMs, revalidateOnFocus, live]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { ...state, reload };
}
