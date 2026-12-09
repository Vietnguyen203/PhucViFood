import { useEffect, useRef, useState } from 'react';

/** Bề rộng thật của khung chứa (theo dõi khi đổi cỡ), để vẽ biểu đồ đúng pixel và chọn số nhãn trục vừa chỗ. */
export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}
