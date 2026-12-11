import { useState, type CSSProperties } from "react";
import { donutSlices, percent } from "../lib/charts";
import { revealAttr, useReveal } from "../lib/useReveal";

/** Một mục của biểu đồ: tên, giá trị và (tùy chọn) dòng phụ như "12 đơn". */
export interface ChartItem { key: string; name: string; value: number; sub?: string }

/** Màu các lát theo thứ tự, chỉ trộn từ biến màu sẵn có. */
const SLICE_COLORS = [
  "var(--color-primary)", "var(--color-accent)", "var(--color-success)", "var(--color-primary-dark)",
  "color-mix(in srgb, var(--color-primary) 45%, var(--color-surface))", "var(--color-muted)",
  "color-mix(in srgb, var(--color-accent) 45%, var(--color-surface))",
];

/** Màu thứ `i` trong bảng màu biểu đồ (lặp lại khi nhiều hơn số màu), để nhiều biểu đồ trên một trang dùng chung màu theo nhóm. */
export const chartColor = (i: number): string => SLICE_COLORS[((i % SLICE_COLORS.length) + SLICE_COLORS.length) % SLICE_COLORS.length];

/**
 * Biểu đồ tròn rỗng giữa kèm chú thích (giá trị, phần trăm). Mục bằng 0 không vẽ lát nhưng vẫn ghi trong chú thích
 * để admin thấy đủ các nhóm. Rê chuột lên lát hoặc dòng chú thích để làm nổi.
 */
export function DonutChart({ items, label, center, centerSub, format, empty }: {
  items: ChartItem[]; label: string; center: string; centerSub: string; format: (v: number) => string; empty: string;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const [reveal, shown] = useReveal<HTMLDivElement>();
  const slices = donutSlices(items, (i) => i.value, 90, 90, 86, 54);
  if (slices.length === 0) return <p className="ad-muted">{empty}</p>;
  const colorOf = (key: string) => SLICE_COLORS[items.findIndex((i) => i.key === key) % SLICE_COLORS.length];
  const shareOf = (key: string) => slices.find((s) => s.item.key === key)?.share ?? 0;
  return (
    <div className="pt-donut" ref={reveal} data-reveal={revealAttr(shown)}>
      <svg viewBox="0 0 180 180" width="180" height="180" role="img" aria-label={`${label}: ${slices.map((s) => `${s.item.name} ${percent(s.share)}`).join(", ")}`}>
        {slices.map((s, n) => (
          <path key={s.item.key} d={s.path} style={{ "--i": n, fill: colorOf(s.item.key), opacity: hover && hover !== s.item.key ? 0.35 : 1 } as CSSProperties} stroke="var(--color-surface)" strokeWidth={2}
            onPointerEnter={() => setHover(s.item.key)} onPointerLeave={() => setHover(null)}>
            <title>{`${s.item.name}: ${format(s.value)} (${percent(s.share)})`}</title>
          </path>
        ))}
        <text x="90" y="88" textAnchor="middle" className="pt-donut-total ad-donut-total">{center}</text>
        <text x="90" y="108" textAnchor="middle" className="pt-axis">{centerSub}</text>
      </svg>
      <ul className="pt-donut-legend">
        {items.map((i, n) => (
          <li key={i.key} style={{ "--i": n } as CSSProperties} className={`${hover === i.key ? "is-hover" : ""}${i.value > 0 ? "" : " is-zero"}`} onPointerEnter={() => setHover(i.key)} onPointerLeave={() => setHover(null)}>
            <i style={{ background: i.value > 0 ? colorOf(i.key) : "var(--color-line)" }} />
            <span>{i.name}{i.sub && <small className="ad-donut-sub">{i.sub}</small>}</span>
            <b>{format(i.value)}</b>
            <small>{i.value > 0 ? percent(shareOf(i.key)) : "0%"}</small>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Biểu đồ cột nằm ngang một chuỗi số (tên dài vẫn đọc được), xếp sẵn theo thứ tự truyền vào. */
export function HBarChart({ items, label, format, empty }: { items: ChartItem[]; label: string; format: (v: number) => string; empty: string }) {
  const [reveal, shown] = useReveal<HTMLOListElement>();
  if (items.length === 0) return <p className="ad-muted">{empty}</p>;
  const top = Math.max(1, ...items.map((i) => i.value));
  return (
    <ol className="pt-bars" aria-label={label} ref={reveal} data-reveal={revealAttr(shown)}>
      {items.map((i, n) => (
        <li key={i.key} style={{ "--i": n } as CSSProperties}>
          <div className="pt-bars-head">
            <span className="pt-bars-name" title={i.name}>{i.name}</span>
            {i.sub && <small className="ad-muted ad-hbar-sub">{i.sub}</small>}
          </div>
          <div className="pt-bars-row" role="img" aria-label={`${i.name}: ${format(i.value)}${i.sub ? `, ${i.sub}` : ""}`}>
            <span className="pt-bars-fill is-views" style={{ width: `${i.value > 0 ? Math.max(2, (i.value / top) * 85) : 0}%` }} />
            <b>{format(i.value)}</b>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Một thanh của biểu đồ chồng: tổng và các đoạn (vd từng kênh của một team). */
export interface StackedBar { key: string; name: string; sub?: string; total: number; segments: Array<{ key: string; name: string; value: number }> }

/**
 * Biểu đồ thanh ngang chồng đoạn: mỗi thanh dài theo tổng, chia đoạn theo nhóm (màu theo `colorOf`), kèm chú thích nhóm bên dưới.
 * Rê chuột lên đoạn để xem số; trình đọc màn hình đọc đủ từng đoạn qua aria-label của thanh.
 */
export function StackedBarChart({ bars, legend, colorOf, label, format, empty }: {
  bars: StackedBar[]; legend: Array<{ key: string; name: string }>; colorOf: (key: string) => string; label: string; format: (v: number) => string; empty: string;
}) {
  const [reveal, shown] = useReveal<HTMLOListElement>();
  if (bars.length === 0) return <p className="ad-muted">{empty}</p>;
  const top = Math.max(1, ...bars.map((b) => b.total));
  return (
    <>
      <ol className="pt-bars ad-stack" aria-label={label} ref={reveal} data-reveal={revealAttr(shown)}>
        {bars.map((b, n) => (
          <li key={b.key} style={{ "--i": n } as CSSProperties}>
            <div className="pt-bars-head">
              <span className="pt-bars-name" title={b.name}>{b.name}</span>
              {b.sub && <small className="ad-muted ad-hbar-sub">{b.sub}</small>}
            </div>
            <div className="pt-bars-row" role="img" aria-label={`${b.name}: ${format(b.total)}; ${b.segments.map((s) => `${s.name} ${format(s.value)}`).join(", ")}`}>
              <span className="ad-stack-track" style={{ width: `${Math.max(2, (b.total / top) * 85)}%` }}>
                {b.segments.map((s) => (
                  <span key={s.key} className="ad-stack-seg" style={{ flexGrow: s.value, background: colorOf(s.key) }} title={`${s.name}: ${format(s.value)}`} />
                ))}
              </span>
              <b>{format(b.total)}</b>
            </div>
          </li>
        ))}
      </ol>
      <ul className="ad-stack-legend" aria-label="Chú thích màu">
        {legend.map((l) => <li key={l.key}><i style={{ background: colorOf(l.key) }} />{l.name}</li>)}
      </ul>
    </>
  );
}
