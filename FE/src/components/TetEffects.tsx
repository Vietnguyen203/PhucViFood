import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { burst, coupletSize, launch, makePetal, petalCount, sparkAlpha, stepPetal, stepRockets, stepSparks, type Petal, type Rocket, type Spark } from "../lib/tetEffects";

/** Thời điểm (giây sau khi mở trang) các quả pháo nổ lúc mở trang. */
const OPENING_BURSTS = [0.3, 0.7, 1.1, 1.6, 2.0, 2.5, 2.9, 3.4, 3.9, 4.5];
/** Cuộn tới khối set quà hoặc đếm ngược lần đầu: nổ thêm một loạt ngắn (giây kể từ lúc thấy khối). */
const SECTION_BURSTS = [0, 0.35, 0.7];
const SECTION_SELECTOR = ".lp-cards, .lp-countdown";
const SPARKS_PER_BURST = 48;
/** Lướt tới banner: mỗi góc dưới màn hình bắn chừng này quả, cách nhau CORNER_GAP giây. */
const CORNER_ROCKETS = 3;
const CORNER_GAP = 0.35;

/** Câu đối: vế đầu bên phải, vế sau bên trái (đọc từ phải sang như câu đối treo cửa). Mỗi chữ một dòng. */
const COUPLET_RIGHT = "An khang thịnh vượng";
const COUPLET_LEFT = "Vạn sự như ý";
/** Câu đối mở ra khi thấy được chừng này phần banner, cuộn lại khi banner khuất dần; lần đầu chờ chút cho thấy cuộn đang cuộn. */
const COUPLET_VISIBLE = 0.4;
const COUPLET_FIRST_DELAY = 300;
/** Câu đối dài bằng ảnh banner, cách mép trên/dưới chừng này px; ảnh thấp hơn COUPLET_MIN_H thì không hiện câu đối. */
const COUPLET_INSET = 8;
const COUPLET_MIN_H = 100;

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Hiệu ứng chủ đề Tết của landing page: pháo hoa lúc mở trang, khi lướt tới banner (bắn từ hai góc dưới) và khi cuộn tới khối set quà/đếm ngược,
 * hoa mai và hoa đào rơi nhẹ, hai cuộn câu đối dài bằng banner mở ra hai bên khi lướt tới banner (không có trên điện thoại).
 * Chỉ để trang trí: không nhận thao tác (pointer-events: none), trình đọc màn hình bỏ qua, tắt hẳn khi máy bật giảm chuyển động.
 * Màu lấy từ biến CSS của chủ đề Tết (--color-primary, --color-accent, --lp-peach).
 */
export function TetEffects() {
  const [reduce] = useState(reducedMotion);
  const [open, setOpen] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  /** Bắn pháo từ hai góc dưới (vòng vẽ pháo hoa gán hàm này). */
  const fireCorners = useRef<() => void>(() => {});

  // Câu đối nằm ngay trong khối banner (luôn đi theo banner), dài bằng ảnh banner (máy tính: cả banner; điện thoại: phần
  // ảnh phía trên chữ); bề rộng giấy và cỡ chữ theo chiều dài; đo lại khi ảnh đổi cỡ.
  const [hero, setHero] = useState<HTMLElement | null>(null);
  const [place, setPlace] = useState<CSSProperties | undefined>();
  useEffect(() => {
    const root = canvas.current?.closest<HTMLElement>(".lp-root");
    const section = root?.querySelector<HTMLElement>(".lp-hero");
    const image = section?.querySelector<HTMLElement>(".lp-hero-image") ?? section;
    if (!section || !image) return;
    setHero(section);
    const words = Math.max(COUPLET_LEFT.split(" ").length, COUPLET_RIGHT.split(" ").length);
    const measure = () => {
      // offsetHeight là cỡ trong CSS; getBoundingClientRect nhân thêm zoom của trang nên lệch.
      const height = image.offsetHeight - 2 * COUPLET_INSET;
      if (height < COUPLET_MIN_H) { setPlace(undefined); return; }
      const { paperWidth, fontSize } = coupletSize(height, words);
      setPlace({ top: COUPLET_INSET, height, "--lp-couplet-h": `${height}px`, "--lp-couplet-w": `${paperWidth}px`, "--lp-couplet-font": `${fontSize}px` } as CSSProperties);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(image);
    // Lướt tới banner: câu đối mở ra và pháo bắn từ hai góc dưới; banner khuất thì câu đối cuộn lại.
    let shown = false;
    let first = true;
    let t = 0;
    const io = new IntersectionObserver(([e]) => {
      const visible = e.intersectionRatio >= COUPLET_VISIBLE;
      if (visible === shown) return;
      shown = visible;
      window.clearTimeout(t);
      if (!visible) { setOpen(false); return; }
      t = window.setTimeout(() => { setOpen(true); fireCorners.current(); }, first ? COUPLET_FIRST_DELAY : 0);
      first = false;
    }, { threshold: [0, COUPLET_VISIBLE, 1] });
    io.observe(section);
    return () => { ro.disconnect(); io.disconnect(); window.clearTimeout(t); };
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
    let rockets: Rocket[] = [];
    let launches: Array<{ at: number; left: boolean }> = []; // pháo chờ bắn từ góc, theo thời điểm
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

    fireCorners.current = () => {
      for (let i = 0; i < CORNER_ROCKETS; i++) for (const left of [true, false]) launches.push({ at: elapsed + i * CORNER_GAP + (left ? 0 : CORNER_GAP / 2), left });
    };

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
      // Pháo từ góc dưới: bay chéo vào trong, nổ ở khoảng 1/4..1/2 chiều cao màn hình.
      launches = launches.filter((l) => {
        if (elapsed < l.at) return true;
        const x0 = l.left ? width * 0.02 : width * 0.98;
        const tx = l.left ? width * (0.12 + Math.random() * 0.2) : width * (0.68 + Math.random() * 0.2);
        rockets.push(launch(x0, height, tx, height * (0.22 + Math.random() * 0.25), Math.random() < 0.5 ? gold : peach));
        return false;
      });
      const moved = stepRockets(rockets, dt);
      rockets = moved.flying;
      for (const r of moved.exploded) sparks = sparks.concat(burst(r.x, r.y, [r.color, gold, red], SPARKS_PER_BURST));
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
      // Đuôi pháo: vệt sáng ngắn ngược hướng bay.
      ctx.globalAlpha = 1;
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      for (const r of rockets) {
        ctx.strokeStyle = r.color;
        ctx.beginPath();
        ctx.moveTo(r.x, r.y);
        ctx.lineTo(r.x - r.vx * 0.05, r.y - r.vy * 0.05);
        ctx.stroke();
      }
      ctx.globalAlpha = 0.85;
      petals.forEach(drawPetal);
      ctx.globalAlpha = 1;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); seen.disconnect(); window.removeEventListener("resize", resize); fireCorners.current = () => {}; };
  }, []);

  if (reduce) return null;
  return (
    <>
      <div className="lp-fx" aria-hidden="true"><canvas ref={canvas} className="lp-fx-canvas" /></div>
      {hero && place && createPortal(
        <div className="lp-couplets" aria-hidden="true">
          <Couplet text={COUPLET_LEFT} side="left" open={open} style={place} />
          <Couplet text={COUPLET_RIGHT} side="right" open={open} style={place} />
        </div>,
        hero,
      )}
    </>
  );
}

function Couplet({ text, side, open, style }: { text: string; side: "left" | "right"; open: boolean; style?: CSSProperties }) {
  return (
    <div className={`lp-couplet is-${side}${open ? " is-open" : ""}`} style={style}>
      <span className="lp-couplet-rod" />
      <span className="lp-couplet-paper"><span>{text.split(" ").map((w, i) => <span key={i}>{w}</span>)}</span></span>
      <span className="lp-couplet-rod" />
    </div>
  );
}
