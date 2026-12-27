import { useEffect, useState } from "react";
import { onToast, type ToastMessage } from "../lib/toast";

const SHOW_MS = 2400;
const CLOSE_MS = 250;
type Phase = "enter" | "open" | "closing";

/** Hiện thông báo mới nhất ở đáy màn hình: trồi lên khi mở, mờ và hạ xuống khi đóng (lớp is-open). */
export function CustomerToasts() {
  const [toast, setToast] = useState<(ToastMessage & { phase: Phase }) | null>(null);
  useEffect(() => onToast((t) => setToast({ ...t, phase: "enter" })), []);
  useEffect(() => {
    if (!toast) return;
    const next = (phase: Phase | null) => setToast((c) => (c && c.id === toast.id ? (phase ? { ...c, phase } : null) : c));
    if (toast.phase === "enter") {
      // Hai khung hình: trình duyệt vẽ trạng thái đóng trước, rồi mới chuyển sang mở để có hiệu ứng.
      let raf = requestAnimationFrame(() => { raf = requestAnimationFrame(() => next("open")); });
      return () => cancelAnimationFrame(raf);
    }
    const t = window.setTimeout(() => next(toast.phase === "open" ? "closing" : null), toast.phase === "open" ? SHOW_MS : CLOSE_MS);
    return () => window.clearTimeout(t);
  }, [toast]);
  return (
    <div className="shop-toasts" role="status" aria-live="polite">
      {toast && <div key={toast.id} className={`shop-toast t-toast${toast.phase === "open" ? " is-open" : ""}`}>{toast.text}</div>}
    </div>
  );
}
