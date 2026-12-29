import { useCallback, useEffect, useRef, useState } from "react";

const SEEN_KEY = "pv.intro.seen";
/** Thời gian màn chào đứng yên trước khi tự thu về banner. */
const HOLD_MS = 1200;
/** Khớp thời gian thu nhỏ trong home.css (.home-intro.is-closing). */
const CLOSE_MS = 600;

/** Chỉ hiện lần đầu mở web trong phiên (tải lại hay quay về trang chủ không hiện nữa), và không hiện khi bật giảm chuyển động. */
function shouldShow(): boolean {
  try {
    return !sessionStorage.getItem(SEEN_KEY) && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/** Khung banner trên màn hình dưới dạng clip-path, để màn chào thu nhỏ về đúng chỗ banner. */
function bannerClip(): string {
  const el = document.querySelector(".home-banner-main");
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (!el) return `inset(${vh / 2}px ${vw / 2}px round 24px)`;
  const r = el.getBoundingClientRect();
  const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
  const px = (n: number) => `${Math.max(0, Math.round(n))}px`;
  return `inset(${px(r.top)} ${px(vw - r.right)} ${px(vh - r.bottom)} ${px(r.left)} round ${radius}px)`;
}

/**
 * Màn chào ở trang chủ (kiểu trang giới thiệu tập đoàn): nền đỏ thương hiệu, tên cửa hàng và khẩu hiệu,
 * sau khoảng 1 giây (hoặc khi khách cuộn, bấm, gõ phím) thì thu nhỏ về đúng khung banner rồi biến mất.
 * Chỉ để trang trí: không nhận focus, trình đọc màn hình bỏ qua.
 */
export function HomeIntro() {
  const [phase, setPhase] = useState<"off" | "show" | "closing">(() => (shouldShow() ? "show" : "off"));
  const [clip, setClip] = useState<string>();
  const closing = useRef(false);

  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    setClip(bannerClip());
    setPhase("closing");
  }, []);

  useEffect(() => {
    if (phase !== "show") return;
    try { sessionStorage.setItem(SEEN_KEY, "1"); } catch { /* chế độ riêng tư chặn lưu: lần sau hiện lại, không sao */ }
    const timer = window.setTimeout(close, HOLD_MS);
    const events = ["wheel", "touchmove", "keydown", "pointerdown"] as const;
    events.forEach((e) => window.addEventListener(e, close, { passive: true }));
    return () => {
      window.clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, close));
    };
  }, [phase, close]);

  useEffect(() => {
    if (phase !== "closing") return;
    const timer = window.setTimeout(() => setPhase("off"), CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [phase]);

  if (phase === "off") return null;
  return (
    <div className={`home-intro${phase === "closing" ? " is-closing" : ""}`} style={clip ? { clipPath: clip } : undefined} aria-hidden="true">
      <span className="home-intro-glow a" />
      <span className="home-intro-glow b" />
      <div className="home-intro-lockup">
        <strong>Phúc Vị Foods</strong>
        <p>Hương vị của hạnh phúc</p>
      </div>
    </div>
  );
}
