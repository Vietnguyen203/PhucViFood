import { describe, expect, it } from "vitest";
import { burst, coupletSize, launch, makePetal, petalCount, sparkAlpha, stepPetal, stepRockets, stepSparks } from "./tetEffects";

const fixed = () => 0.5;

describe("pháo hoa", () => {
  it("nổ đủ số tia, chia màu lần lượt, bắt đầu tại tâm", () => {
    const s = burst(100, 50, ["đỏ", "vàng"], 4, fixed);
    expect(s).toHaveLength(4);
    expect(s.map((x) => x.color)).toEqual(["đỏ", "vàng", "đỏ", "vàng"]);
    expect(s.every((x) => x.x === 100 && x.y === 50)).toBe(true);
  });

  it("tia rơi dần vì trọng lực, mờ dần và biến mất khi hết đời", () => {
    const [s] = burst(0, 0, ["đỏ"], 1, fixed);
    const [next] = stepSparks([{ ...s, vx: 0, vy: 0 }], 0.1);
    expect(next.y).toBeGreaterThanOrEqual(0);
    expect(next.vy).toBeGreaterThan(0);
    expect(sparkAlpha(next)).toBeLessThan(1);
    expect(stepSparks([s], 2)).toEqual([]);
  });
});

describe("hoa rơi", () => {
  it("điện thoại ít hoa hơn máy tính", () => {
    expect(petalCount(375)).toBeLessThan(petalCount(1280));
  });

  it("lẫn hoa đào và hoa mai", () => {
    expect(makePetal(400, 800, () => 0.1).peach).toBe(true);
    expect(makePetal(400, 800, () => 0.9).peach).toBe(false);
  });

  it("rơi xuống; rơi khỏi đáy thì quay lại phía trên khung nhìn", () => {
    const p = makePetal(400, 800, fixed, true);
    expect(stepPetal(p, 1, 400, 800, fixed).y).toBeGreaterThan(p.y);
    const out = stepPetal({ ...p, y: 900 }, 0.1, 400, 800, fixed);
    expect(out.y).toBeLessThan(0);
  });
});

describe("câu đối", () => {
  it("cuộn dài thì giấy rộng và chữ to hơn, có giới hạn", () => {
    const small = coupletSize(109, 4), mid = coupletSize(406, 4), big = coupletSize(624, 4);
    expect(small.fontSize).toBeLessThan(mid.fontSize);
    expect(mid.fontSize).toBeLessThan(big.fontSize);
    expect(coupletSize(5000, 4).paperWidth).toBe(124);
  });
  it("chữ không cao quá chỗ chia đều trên cuộn ngắn", () => {
    const s = coupletSize(109, 4);
    expect(s.fontSize * 1.2 * 4).toBeLessThanOrEqual(109);
  });
});

describe("pháo bắn từ góc", () => {
  it("bay lên và nổ gần đúng điểm nhắm", () => {
    let rockets = [launch(0, 800, 300, 200, "vàng")];
    let boom: { x: number; y: number } | undefined;
    for (let i = 0; i < 1000 && !boom; i++) {
      const r = stepRockets(rockets, 0.01);
      rockets = r.flying;
      boom = r.exploded[0];
    }
    expect(boom).toBeDefined();
    expect(Math.abs(boom!.x - 300)).toBeLessThan(15);
    expect(Math.abs(boom!.y - 200)).toBeLessThan(15);
  });
});
