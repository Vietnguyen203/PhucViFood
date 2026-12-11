import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Báo khi phần tử đã cuộn tới (hiện trên màn hình) để chạy hiệu ứng xuất hiện một lần, dùng cho biểu đồ.
 * Trả callback ref (gắn được cả khi phần tử hiện sau, vd dữ liệu tải xong) và cờ đã hiện. Trình duyệt không có
 * IntersectionObserver hoặc người dùng bật "giảm chuyển động" thì coi như đã hiện ngay (không có hiệu ứng).
 */
export function useReveal<T extends Element>(): [(el: T | null) => void, boolean] {
  const [shown, setShown] = useState(() => typeof IntersectionObserver === 'undefined' || !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const io = useRef<IntersectionObserver | null>(null);
  const ref = useCallback((el: T | null) => {
    io.current?.disconnect();
    io.current = null;
    if (!el || shown) return;
    io.current = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      setShown(true);
      io.current?.disconnect();
    }, { threshold: 0.15 });
    io.current.observe(el);
  }, [shown]);
  useEffect(() => () => io.current?.disconnect(), []);
  return [ref, shown];
}

/** Giá trị thuộc tính data-reveal: CSS ẩn biểu đồ khi "wait" và chạy hiệu ứng khi "in". */
export const revealAttr = (shown: boolean): 'in' | 'wait' => (shown ? 'in' : 'wait');
