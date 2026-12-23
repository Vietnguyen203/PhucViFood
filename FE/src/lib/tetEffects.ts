/** Tính toán chuyển động cho hiệu ứng Tết của landing page (pháo hoa, hoa mai và hoa đào rơi). Hàm thuần để test, vẽ ở components/TetEffects. */

export interface Spark { x: number; y: number; vx: number; vy: number; life: number; color: string }
/** peach: hoa đào (hồng), không thì hoa mai (vàng). */
export interface Petal { x: number; y: number; r: number; speed: number; sway: number; phase: number; peach: boolean }

type Rand = () => number;

/** Trọng lực kéo tia pháo hoa xuống (px/giây²) và thời gian sống của một tia (giây). */
const GRAVITY = 260;
const SPARK_LIFE = 1.3;

/** Một quả pháo nổ tại (x, y): tia bắn đều ra mọi hướng, tốc độ lệch nhau một chút cho tự nhiên. */
export function burst(x: number, y: number, colors: string[], count: number, rand: Rand = Math.random): Spark[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2 + rand() * 0.2;
    const speed = 160 + rand() * 170;
    return { x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: SPARK_LIFE, color: colors[i % colors.length] };
  });
}

/** Tiến `dt` giây: tia bay theo vận tốc, bị trọng lực kéo, chậm dần; tia hết đời bị bỏ. */
export function stepSparks(sparks: Spark[], dt: number): Spark[] {
  const drag = Math.pow(0.35, dt);
  return sparks
    .map((s) => ({ ...s, x: s.x + s.vx * dt, y: s.y + s.vy * dt, vx: s.vx * drag, vy: s.vy * drag + GRAVITY * dt, life: s.life - dt }))
    .filter((s) => s.life > 0);
}

/** Độ sáng của tia (0..1) theo phần đời còn lại, để tắt dần. */
export const sparkAlpha = (s: Spark) => Math.max(0, Math.min(1, s.life / SPARK_LIFE));

/** Số bông hoa rơi cùng lúc: điện thoại ít hơn để nhẹ máy và đỡ rối mắt. */
export const petalCount = (width: number) => (width < 768 ? 10 : 22);

/** Bông hoa mới ở trên khung nhìn (hoặc rải khắp khung khi mới mở trang). */
export function makePetal(width: number, height: number, rand: Rand = Math.random, anywhere = false): Petal {
  return {
    x: rand() * width,
    y: anywhere ? rand() * height : -20 - rand() * 60,
    r: 3 + rand() * 3,
    speed: 28 + rand() * 30,
    sway: 14 + rand() * 18,
    phase: rand() * Math.PI * 2,
    peach: rand() < 0.5,
  };
}

/** Tiến `dt` giây: rơi chậm, đung đưa ngang; rơi khỏi đáy thì quay lại từ trên. */
export function stepPetal(p: Petal, dt: number, width: number, height: number, rand: Rand = Math.random): Petal {
  const y = p.y + p.speed * dt;
  if (y > height + 20) return makePetal(width, height, rand);
  const phase = p.phase + dt * 1.3;
  return { ...p, y, phase, x: p.x + Math.cos(phase) * p.sway * dt };
}

/**
 * Cỡ câu đối theo chiều dài cuộn (px): giấy rộng khoảng 1/5 chiều dài (trong 40..124px), chữ khoảng 0,4 bề rộng
 * để chữ dài nhất ("khang", "vượng") vừa giấy, và không cao quá chỗ chia đều cho `words` chữ.
 */
export function coupletSize(length: number, words: number): { paperWidth: number; fontSize: number } {
  const paperWidth = Math.round(Math.min(124, Math.max(40, length * 0.2)));
  const fontSize = Math.round(Math.max(11, Math.min(paperWidth * 0.4, (length - 40) / (words * 1.2))));
  return { paperWidth, fontSize };
}

/** Quả pháo đang bay lên: tới đỉnh (hết đà đi lên) thì nổ. */
export interface Rocket { x: number; y: number; vx: number; vy: number; color: string }

/** Bắn từ (x0, y0) sao cho đỉnh đường bay rơi đúng (tx, ty) (ty phía trên y0), theo trọng lực của tia pháo. */
export function launch(x0: number, y0: number, tx: number, ty: number, color: string): Rocket {
  const vy = -Math.sqrt(2 * GRAVITY * Math.max(1, y0 - ty));
  const t = -vy / GRAVITY; // thời gian lên tới đỉnh
  return { x: x0, y: y0, vx: (tx - x0) / t, vy, color };
}

/** Tiến `dt` giây: pháo bay theo trọng lực; quả nào hết đà đi lên thì trả về chỗ nổ. */
export function stepRockets(rockets: Rocket[], dt: number): { flying: Rocket[]; exploded: Rocket[] } {
  const flying: Rocket[] = [], exploded: Rocket[] = [];
  for (const r of rockets) {
    const next = { ...r, x: r.x + r.vx * dt, y: r.y + r.vy * dt, vy: r.vy + GRAVITY * dt };
    (next.vy >= 0 ? exploded : flying).push(next);
  }
  return { flying, exploded };
}
