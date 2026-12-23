import { useEffect, useRef, useState, type CSSProperties } from "react";
import { burst, makePetal, petalCount, sparkAlpha, stepPetal, stepSparks, type Petal, type Spark } from "../lib/tetEffects";

/** Thời điểm (giây sau khi mở trang) các quả pháo nổ lúc mở trang. */
const OPENING_BURSTS = [0.3, 0.7, 1.1, 1.6, 2.0, 2.5, 2.9, 3.4, 3.9, 4.5];
/** Cuộn tới khối set quà hoặc đếm ngược lần đầu: nổ thêm một loạt ngắn (giây kể từ lúc thấy khối). */
const SECTION_BURSTS = [0, 0.35, 0.7];
const SECTION_SELECTOR = ".lp-cards, .lp-countdown";
const SPARKS_PER_BURST = 48;

/** Câu đối: vế đầu bên phải, vế sau bên trái (đọc từ phải sang như câu đối treo cửa). Mỗi chữ một dòng. */
const COUPLET_RIGHT = "An khang thịnh vượng";
const COUPLET_LEFT = "Vạn sự như ý";
/** Câu đối mở ra sau chừng này ms, và cuộn lại khi khách cuộn trang quá chừng này phần chiều cao màn hình (để không che sản phẩm). */
const COUPLET_OPEN_DELAY = 400;
const COUPLET_TOP_ZONE = 0.35;
/** Từ bề rộng này hai bên trang (--lp-max 1440px) còn đủ chỗ cho câu đối, nên giữ luôn kể cả khi cuộn. */
const COUPLET_STAY_MIN_WIDTH = 1720;
/** Câu đối dài bằng ảnh banner, cách mép trên/dưới chừng này px; ảnh thấp hơn COUPLET_MIN_H thì giữ cỡ mặc định của CSS. */
const COUPLET_INSET = 8;
const COUPLET_MIN_H = 100;

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Hiệu ứng chủ đề Tết của landing page: pháo hoa lúc mở trang và khi cuộn tới khối set quà/đếm ngược,
 * hoa mai và hoa đào rơi nhẹ, hai cuộn câu đối mở ra hai bên khi ở đầu trang.
 * Chỉ để trang trí: không nhận thao tác (pointer-events: none), trình đọc màn hình bỏ qua, tắt hẳn khi máy bật giảm chuyển động.
 * Màu lấy từ biến CSS của chủ đề Tết (--color-primary, --color-accent, --lp-peach).
 */
export function TetEffects() {
  const [reduce] = useState(reducedMotion);
  const [open, setOpen] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);

  // Câu đối: mở khi ở đầu trang, cuộn lại khi khách cuộn xuống (màn hình rộng đủ lề thì CSS giữ luôn).
  useEffect(() => {
    if (reduce) return;
    let ready = false;
    const wide = window.matchMedia(`(min-width: ${COUPLET_STAY_MIN_WIDTH}px)`);
    const update = () => setOpen(ready && (wide.matches || window.scrollY < window.innerHeight * COUPLET_TOP_ZONE));
    const t = window.setTimeout(() => { ready = true; update(); }, COUPLET_OPEN_DELAY);
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => { window.clearTimeout(t); window.removeEventListener("scroll", update); window.removeEventListener("resize", update); };
  }, [reduce]);

  // Câu đối dài bằng ảnh banner (máy tính: cả banner; điện thoại: phần ảnh phía trên chữ), đo lại khi banner đổi cỡ.
  const [place, setPlace] = useState<CSSProperties | undefined>();
  useEffect(() => {
    const root = canvas.current?.closest(".lp-root");
    const target = root?.querySelector<HTMLElement>(".lp-hero-image") ?? root?.querySelector<HTMLElement>(".lp-hero");
    if (!target) return;
    const measure = () => {
      const r = target.getBoundingClientRect();
      const height = r.height - 2 * COUPLET_INSET;
      setPlace(height >= COUPLET_MIN_H ? { top: r.top + window.scrollY + COUPLET_INSET, height } : undefined);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(target);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const root = el.closest(".lp-root");
    const css = getComputedStyle(root ?? document.documentElement);
    const red = css.getPropertyValue("--color-primary").trim();
    const gold = css.getPropertyValue("--color-accent").trim();
    const peach = css.getPropertyValue("--lp-peach").trim() || gold;

    let width = 0;
    let height = 0;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      el.width = width * dpr;
      el.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    let sparks: Spark[] = [];
    let petals: Petal[] = Array.from({ length: petalCount(width) }, () => makePetal(width, height, Math.random, true));
    let elapsed = 0;
    let queue = [...OPENING_BURSTS]; // thời điểm các quả pháo còn chờ nổ, tăng dần
    let last = performance.now();
    let frame = 0;

    // Mỗi khối set quà/đếm ngược chỉ nổ một lần, lúc khách cuộn tới.
    const seen = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        seen.unobserve(e.target);
        queue = [...queue, ...SECTION_BURSTS.map((d) => elapsed + d)].sort((a, b) => a - b);
      }
    }, { threshold: 0.3 });
    root?.querySelectorAll(SECTION_SELECTOR).forEach((n) => seen.observe(n));

    const drawPetal = (p: Petal) => {
      ctx.fillStyle = p.peach ? peach : gold;
      for (let i = 0; i < 5; i++) {
        const a = p.phase + (i / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(p.x + Math.cos(a) * p.r * 0.7, p.y + Math.sin(a) * p.r * 0.7, p.r * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = red;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 0.45, 0, Math.PI * 2);
      ctx.fill();
    };

    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05); // tab bị ẩn rồi mở lại: không nhảy cóc
      last = now;
      elapsed += dt;
      while (queue.length && elapsed >= queue[0]) {
        queue.shift();
        sparks = sparks.concat(burst(width * (0.12 + Math.random() * 0.76), height * (0.12 + Math.random() * 0.3), [gold, red, peach, gold], SPARKS_PER_BURST));
      }
      sparks = stepSparks(sparks, dt);
      petals = petals.map((p) => stepPetal(p, dt, width, height));

      ctx.clearRect(0, 0, width, height);
      for (const s of sparks) {
        ctx.globalAlpha = sparkAlpha(s);
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 0.85;
      petals.forEach(drawPetal);
      ctx.globalAlpha = 1;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); seen.disconnect(); window.removeEventListener("resize", resize); };
  }, []);

  if (reduce) return null;
  return (
    <div className="lp-fx" aria-hidden="true">
      <canvas ref={canvas} className="lp-fx-canvas" />
      <Couplet text={COUPLET_LEFT} side="left" open={open} style={place} />
      <Couplet text={COUPLET_RIGHT} side="right" open={open} style={place} />
    </div>
  );
}

function Couplet({ text, side, open, style }: { text: string; side: "left" | "right"; open: boolean; style?: CSSProperties }) {
  return (
    <div className={`lp-couplet is-${side}${open ? " is-open" : ""}`} style={style}>
      <span className="lp-couplet-rod" />
      <span className="lp-couplet-paper">{text.split(" ").map((w, i) => <span key={i}>{w}</span>)}</span>
      <span className="lp-couplet-rod" />
    </div>
  );
}
