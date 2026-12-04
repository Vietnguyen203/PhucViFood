import { useEffect, type RefObject } from "react";

/**
 * Các mục con trực tiếp của `container` (trừ mục đầu, thường là banner) trượt nhẹ lên và rõ dần khi cuộn tới.
 * Chỉ bật khi trình duyệt hỗ trợ IntersectionObserver và người dùng không bật "giảm chuyển động";
 * không bật thì mọi mục hiện bình thường. Mục được thêm sau (dữ liệu tải xong) cũng được theo dõi.
 */
export function useRevealOnScroll(container: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = container.current;
    if (!root || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.add("is-visible");
        io.unobserve(e.target);
      }
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });

    const watch = () => {
      Array.from(root.children).slice(1).forEach((el) => {
        if (el.classList.contains("reveal") ) return;
        el.classList.add("reveal");
        io.observe(el);
      });
    };
    watch();
    const mo = new MutationObserver(watch);
    mo.observe(root, { childList: true });
    return () => {
      mo.disconnect();
      io.disconnect();
      Array.from(root.children).forEach((el) => el.classList.remove("reveal", "is-visible"));
    };
  }, [container]);
}
