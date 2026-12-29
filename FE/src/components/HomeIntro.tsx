import { useCallback, useEffect, useRef, useState } from "react";

/** Đã hiện trong lần tải trang này chưa (quay lại trang chủ bằng link trong web thì không hiện nữa). */
let shownThisLoad = false;
/** Thời gian màn chào đứng yên trước khi tự thu về banner. */
const HOLD_MS = 1200;
/** Khớp thời gian hai nửa trượt ra trong home.css (.home-intro-half). */
const CLOSE_MS = 750;

/**
 * Hiện mỗi lần tải trang chủ (mở web, F5), không hiện khi bấm link trong web về trang chủ
 * (vào từ trang khác như link sản phẩm rồi mới về trang chủ cũng không hiện), không hiện khi bật giảm chuyển động.
 */
function shouldShow(): boolean {
  if (shownThisLoad || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return false;
  const nav = performance.getEntriesByType?.("navigation")[0];
  const firstPath = nav ? new URL(nav.name).pathname : window.location.pathname;
  return firstPath === "/";
}

/**
 * Màn chào ở trang chủ (kiểu trang giới thiệu tập đoàn): nền đỏ thương hiệu, tên cửa hàng và khẩu hiệu,
 * sau khoảng 1 giây (hoặc khi khách cuộn, bấm, gõ phím) thì tách đôi ở giữa, hai nửa trượt sang hai bên để lộ trang.
 * Chỉ để trang trí: không nhận focus, trình đọc màn hình bỏ qua.
 */
export function HomeIntro() {
  const [phase, setPhase] = useState<"off" | "show" | "closing">(() => (shouldShow() ? "show" : "off"));
  const closing = useRef(false);

  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    setPhase("closing");
  }, []);

  useEffect(() => {
    if (phase !== "show") return;
    shownThisLoad = true;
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
    <div className={`home-intro${phase === "closing" ? " is-closing" : ""}`} aria-hidden="true">
      {/* Hai nửa màn hình, mỗi nửa chứa nguyên bộ chữ đặt giữa màn hình nên khi tách, chữ cũng tách theo. */}
      {(["left", "right"] as const).map((side) => (
        <div key={side} className={`home-intro-half ${side}`}>
          <div className="home-intro-lockup">
            <span className="home-intro-glow a" />
            <span className="home-intro-glow b" />
            <strong>Phúc Vị Foods</strong>
            <p>Hương vị của hạnh phúc</p>
          </div>
        </div>
      ))}
    </div>
  );
}
