import { useEffect, useRef, useState, type CSSProperties } from "react";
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

/** Câu đối hai bên (người dùng chọn "An khang thịnh vượng" bên trái 2026-12-25). Mỗi chữ một dòng. */
const COUPLET_LEFT = "An khang thịnh vượng";
const COUPLET_RIGHT = "Vạn sự như ý";
/** Câu đối hiện ở dạng cuộn chừng này ms rồi mới mở (cho khách thấy cuộn được mở ra). */
const COUPLET_OPEN_DELAY = 400;
/**
 * Câu đối kiểu dải hai bên trang chủ: đứng yên ở khoảng trống hai bên nội dung, cách mép trên màn hình COUPLET_TOP
 * (dưới đầu trang dính), chỉ hiện khi đã kéo qua hết banner và ẩn trước khi chạm chân trang.
 * Giấy rộng tối đa COUPLET_MAX_W, nhỏ hơn COUPLET_MIN_W (khoảng trống hẹp) thì không hiện; dài tối đa COUPLET_MAX_H.
 */
const COUPLET_TOP = 96;
const COUPLET_BOTTOM_GAP = 44;
const COUPLET_MIN_W = 56;
const COUPLET_MAX_W = 150;
const COUPLET_MAX_H = 700;
/** Khoảng trống tối thiểu giữa cuộn câu đối và mép màn hình / mép nội dung. */
const COUPLET_GAP = 16;

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Hiệu ứng chủ đề Tết của landing page: pháo hoa lúc mở trang, khi bắt đầu kéo xuống ở banner (bắn từ hai góc dưới) và khi cuộn tới khối set quà/đếm ngược,
 * hoa mai và hoa đào rơi nhẹ, hai cuộn câu đối ở khoảng trống hai bên nội dung, hiện ra và mở khi đã kéo qua banner (chỉ màn hình đủ rộng).
 * Chỉ để trang trí: không nhận thao tác (pointer-events: none), trình đọc màn hình bỏ qua, tắt hẳn khi máy bật giảm chuyển động.
 * Màu lấy từ biến CSS của chủ đề Tết (--color-primary, --color-accent, --lp-peach).
 */
export function TetEffects() {
  const [reduce] = useState(reducedMotion);
  const [open, setOpen] = useState(false);
  /** Lần chạy tràng pháo: 0 lúc mở trang; tăng mỗi lần khách từ dưới lướt lên lại banner (dựng lại tràng pháo mới). */
  const [crackerRun, setCrackerRun] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  /** Bắn pháo từ hai góc dưới (vòng vẽ pháo hoa gán hàm này). */
  const fireCorners = useRef<() => void>(() => {});

  // Câu đối: cỡ và chỗ theo khoảng trống hai bên nội dung và chiều cao màn hình; hiện khi đã kéo qua banner, ẩn trước chân trang.
  const [place, setPlace] = useState<{ style: CSSProperties; inset: number } | null>(null);
  useEffect(() => {
    const root = canvas.current?.closest<HTMLElement>(".lp-root");
    const page = root?.querySelector<HTMLElement>(".lp-page");
    const section = root?.querySelector<HTMLElement>(".lp-hero");
    if (!root || !page) return;
    const words = Math.max(COUPLET_LEFT.split(" ").length, COUPLET_RIGHT.split(" ").length);
    // Đo bằng offset* (cỡ trong CSS): trang có zoom nên getBoundingClientRect lệch tỷ lệ.
    const measure = () => {
      const zoom = Number(getComputedStyle(document.body).zoom) || 1;
      const gutter = page.offsetLeft + parseFloat(getComputedStyle(page).paddingLeft); // khoảng trống tới mép nội dung
      // Cả cuộn rộng giấy + khung đỏ hai bên (giấy/10 + 4px mỗi bên) + phần trục nhô ra (18px) = 1,2 giấy + 26px; chừa COUPLET_GAP mỗi bên tới mép nội dung.
      const paperWidth = Math.floor(Math.min(COUPLET_MAX_W, (gutter - 2 * COUPLET_GAP - 26) / 1.2));
      const height = Math.min(COUPLET_MAX_H, window.innerHeight / zoom - COUPLET_TOP - COUPLET_BOTTOM_GAP);
      if (paperWidth < COUPLET_MIN_W || height < 200) { setPlace(null); return; }
      const fontSize = Math.min(coupletSize(height, words).fontSize, Math.round(paperWidth * 0.4));
      const inset = Math.max(8, (gutter - (paperWidth * 1.2 + 26)) / 2);
      setPlace({ inset, style: { top: COUPLET_TOP, height, "--lp-couplet-h": `${height}px`, "--lp-couplet-w": `${paperWidth}px`, "--lp-couplet-font": `${fontSize}px` } as CSSProperties });
    };
    // Hiện khi đáy banner đã lên khỏi đầu trang dính và câu đối chưa chạm chân trang (cùng cách với dải trang chủ).
    const update = () => {
      const zoom = Number(getComputedStyle(document.body).zoom) || 1;
      const top = COUPLET_TOP * zoom;
      const heroBottom = section ? section.getBoundingClientRect().bottom : 0;
      const footer = document.querySelector("footer");
      const footerTop = footer ? footer.getBoundingClientRect().top : Infinity;
      setOpen(heroBottom < top && footerTop > top + (window.innerHeight - top) * 0.9);
    };
    // Khách bắt đầu kéo xuống khi đang ở banner thì pháo bắn từ hai góc dưới (banner hiện lại thì được bắn lần nữa).
    let armed = true;
    let lastY = window.scrollY;
    // Đã kéo qua banner (cùng mốc hiện câu đối); từ dưới lướt lên lại banner thì tràng pháo nổ lại.
    let pastHero = false;
    let frame = 0;
    const onScroll = () => {
      const y = window.scrollY;
      const onBanner = section ? section.getBoundingClientRect().bottom > 0 : false;
      if (!onBanner) armed = true;
      else if (armed && y > lastY) { armed = false; fireCorners.current(); }
      const zoom = Number(getComputedStyle(document.body).zoom) || 1;
      const past = section ? section.getBoundingClientRect().bottom < COUPLET_TOP * zoom : false;
      if (pastHero && !past && y < lastY) setCrackerRun((n) => n + 1);
      pastHero = past;
      lastY = y;
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; update(); });
    };
    const onResize = () => { measure(); update(); };
    onResize();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onResize); if (frame) cancelAnimationFrame(frame); };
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
      <Firecrackers key={crackerRun} startMs={crackerRun ? CRACKER_REPLAY_MS : CRACKER_START_MS} />
      {place && (
        <div className={`lp-couplets${open ? " is-shown" : ""}`} aria-hidden="true">
          <Couplet text={COUPLET_LEFT} side="left" open={open} style={{ ...place.style, left: place.inset }} />
          <Couplet text={COUPLET_RIGHT} side="right" open={open} style={{ ...place.style, right: place.inset }} />
        </div>
      )}
    </>
  );
}

/** Một cuộn câu đối: luôn hiện ở dạng cuộn trước rồi mới mở (kể cả khi dựng muộn vì ảnh banner tải chậm). */
function Couplet({ text, side, open, style }: { text: string; side: "left" | "right"; open: boolean; style?: CSSProperties }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setReady(true), COUPLET_OPEN_DELAY);
    return () => window.clearTimeout(t);
  }, []);
  // Co chữ cho vừa khổ giấy: chữ thư pháp mỗi từ rộng khác nhau, đo từ rộng nhất (sau khi font tải xong) rồi thu cỡ nếu tràn.
  const textRef = useRef<HTMLSpanElement>(null);
  const [fit, setFit] = useState(1);
  const fitRef = useRef(1);
  fitRef.current = fit;
  const width = (style as Record<string, unknown> | undefined)?.["--lp-couplet-w"];
  useEffect(() => {
    const el = textRef.current;
    if (!el) return;
    let alive = true;
    const measure = () => {
      if (!alive) return;
      const room = el.clientWidth - 8;
      const widest = Math.max(...Array.from(el.children, (c) => (c as HTMLElement).offsetWidth / fitRef.current));
      setFit(widest > room ? room / widest : 1);
    };
    void document.fonts?.ready.then(measure);
    return () => { alive = false; };
  }, [text, width]);
  return (
    <div className={`lp-couplet is-${side}${open && ready ? " is-open" : ""}`} style={style}>
      <span className="lp-couplet-rod" />
      <span className="lp-couplet-paper"><span ref={textRef} style={{ "--lp-couplet-fit": fit } as CSSProperties}>{text.split(" ").map((w, i) => <span key={i}>{w}</span>)}</span></span>
      <span className="lp-couplet-rod" />
    </div>
  );
}

/** Số quả mỗi tràng pháo đôi (hai hàng so le) và nhịp nổ từ dưới lên. */
const CRACKERS = 20;
const CRACKER_GAP_MS = 130;
const CRACKER_START_MS = 900;
/** Lướt lên lại banner: pháo nổ gần như ngay (banner đã hiện sẵn, không chờ trang tải). */
const CRACKER_REPLAY_MS = 250;

/**
 * Hai tràng pháo đôi treo ở hai góc trên lúc mở (hoặc tải lại) trang và mỗi lần từ dưới lướt lên lại banner: nổ lần lượt từ quả dưới cùng lên (chớp sáng rồi rơi, mờ đi),
 * xong thì gỡ khỏi trang. Chỉ trang trí, không nhận thao tác.
 */
function Firecrackers({ startMs }: { startMs: number }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setDone(true), startMs + CRACKERS * CRACKER_GAP_MS + 700);
    return () => window.clearTimeout(t);
  }, [startMs]);
  if (done) return null;
  const string = (side: "left" | "right") => (
    <div className={`lp-crackers-string is-${side}`} style={{ "--lp-cord-delay": `${startMs}ms`, "--lp-cord-time": `${CRACKERS * CRACKER_GAP_MS}ms` } as CSSProperties}>
      {Array.from({ length: CRACKERS }, (_, i) => (
        <span key={i} className="lp-cracker" style={{ "--lp-cracker-delay": `${startMs + (CRACKERS - 1 - i) * CRACKER_GAP_MS}ms` } as CSSProperties} />
      ))}
    </div>
  );
  return <div className="lp-crackers" aria-hidden="true">{string("left")}{string("right")}</div>;
}
