import { useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { Link } from "react-router";
import { useWidth } from "../lib/useWidth";
import { revealAttr, useReveal } from "../lib/useReveal";
import { axisLabelIndexes, axisTicks, DATE_LABEL_SPACE, donutSlices, linePath, nearestIndex, niceMax, percent, pointX, topWithOther } from "../lib/charts";
import { ACTIVITY_METRIC_LABEL, PRODUCT_AVAILABILITY_LABEL, channelName, periodLabel, type ActivityMetric, type ActivityPoint, type ChannelRow, type ProductAvailability, type StatsInterval } from "../lib/partner";

/** Màu và nét của từng chỉ số: khác cả màu lẫn kiểu nét để không chỉ dựa vào màu. */
const SERIES: Record<ActivityMetric, { color: string; dash?: string }> = {
  clicks: { color: "var(--color-primary)" },
  visitors: { color: "var(--color-primary-dark)", dash: "2 4" },
  productViews: { color: "var(--color-accent)", dash: "8 4" },
  addToCart: { color: "var(--color-success)" },
  checkoutStarts: { color: "var(--color-muted)", dash: "4 3" },
};
const METRICS = Object.keys(SERIES) as ActivityMetric[];

/** Màu các lát biểu đồ tròn theo thứ tự (lấy từ biến màu sẵn có). */
const SLICE_COLORS = [
  "var(--color-primary)", "var(--color-accent)", "var(--color-success)", "var(--color-primary-dark)",
  "color-mix(in srgb, var(--color-primary) 45%, var(--color-surface))", "var(--color-muted)",
];
/** Biểu đồ tròn hiện tối đa chừng này kênh, còn lại gộp thành "Kênh khác". */
const MAX_SLICES = 5;

const PAD = { left: 34, right: 12, top: 12, bottom: 26 };
const LINE_HEIGHT = 240;

/** Biểu đồ đường: diễn biến các chỉ số theo ngày/tháng. Chọn chỉ số bằng chú thích; rê chuột, chạm hoặc phím ←/→ để xem số từng mốc. */
export function ActivityLineChart({ points, interval }: { points: ActivityPoint[]; interval: StatsInterval }) {
  const [shown, setShown] = useState<ActivityMetric[]>(["clicks", "productViews", "addToCart"]);
  const [active, setActive] = useState<number | null>(null);
  const [box, width] = useWidth<HTMLDivElement>();
  const [reveal, revealed] = useReveal<SVGSVGElement>();
  const w = Math.max(0, width - PAD.left - PAD.right);
  const h = LINE_HEIGHT - PAD.top - PAD.bottom;
  const top = niceMax(Math.max(0, ...points.flatMap((p) => shown.map((m) => p[m]))));
  const unit = interval === "day" ? "ngày" : "tháng";
  // Nhãn trục ngang (ngày đầy đủ dd/mm/yyyy) thưa theo bề rộng để không chồng chữ.
  const labelSpace = interval === "day" ? DATE_LABEL_SPACE : 60;
  const labeled = axisLabelIndexes(points.length, w, labelSpace);
  const showLabel = (i: number) => labeled.has(i);
  // Nhãn sát mép thì căn theo mép (không tràn sang cột số bên trái hay ra ngoài khung).
  const anchor = (i: number) => {
    if (points.length <= 1) return "middle";
    const x = pointX(i, points.length, w);
    return x < labelSpace / 2 ? "start" : w - x < labelSpace / 2 ? "end" : "middle";
  };

  const toggle = (m: ActivityMetric) => setShown((s) => (s.includes(m) ? (s.length > 1 ? s.filter((x) => x !== m) : s) : METRICS.filter((x) => x === m || s.includes(x))));
  const onPointer = (e: PointerEvent<SVGSVGElement>) => {
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left - PAD.left;
    setActive(nearestIndex(x, points.length, w));
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    setActive((i) => {
      const cur = i ?? points.length - 1;
      if (e.key === "Home") return 0;
      if (e.key === "End") return points.length - 1;
      return Math.min(points.length - 1, Math.max(0, cur + (e.key === "ArrowRight" ? 1 : -1)));
    });
  };
  const p = active !== null ? points[active] : null;
  const tipLeft = active !== null ? PAD.left + pointX(active, points.length, w) : 0;

  return (
    <div className="pt-chart">
      <div className="pt-legend" role="group" aria-label="Chọn chỉ số hiển thị">
        {METRICS.map((m) => (
          <button key={m} type="button" className="pt-legend-item" aria-pressed={shown.includes(m)} onClick={() => toggle(m)}>
            <svg width="22" height="10" aria-hidden="true"><line x1="1" y1="5" x2="21" y2="5" style={{ stroke: SERIES[m].color }} strokeWidth="3" strokeDasharray={SERIES[m].dash} strokeLinecap="round" /></svg>
            {ACTIVITY_METRIC_LABEL[m]}
          </button>
        ))}
      </div>
      <div
        ref={box} className="pt-line-box" tabIndex={0} onKeyDown={onKey} onBlur={() => setActive(null)}
        aria-label={`Biểu đồ đường theo ${unit}. Dùng phím mũi tên trái phải để xem số từng ${unit}.`}
      >
        {width > 0 && (
          <svg ref={reveal} data-reveal={revealAttr(revealed)} width={width} height={LINE_HEIGHT} onPointerMove={onPointer} onPointerDown={onPointer} onPointerLeave={() => setActive(null)} aria-hidden="true">
            <g transform={`translate(${PAD.left},${PAD.top})`}>
              {axisTicks(top).map((t) => {
                const y = h - (t / top) * h;
                return (
                  <g key={t}>
                    <line x1={0} x2={w} y1={y} y2={y} className="pt-grid" />
                    <text x={-8} y={y} className="pt-axis" textAnchor="end" dominantBaseline="middle">{t}</text>
                  </g>
                );
              })}
              {points.map((pt, i) => showLabel(i) && (
                <text key={pt.period} x={pointX(i, points.length, w)} y={h + 18} className="pt-axis" textAnchor={anchor(i)}>{periodLabel(pt.period)}</text>
              ))}
              {active !== null && <line x1={pointX(active, points.length, w)} x2={pointX(active, points.length, w)} y1={0} y2={h} className="pt-guide" />}
              {shown.map((m) => (
                <g key={m} className="pt-series">
                  <path d={linePath(points.map((pt) => pt[m]), w, h, top)} fill="none" style={{ stroke: SERIES[m].color }} strokeWidth={2.5} strokeDasharray={SERIES[m].dash} strokeLinejoin="round" strokeLinecap="round" />
                  {(points.length <= 31 || active !== null) && points.map((pt, i) => (points.length <= 31 || i === active) && (
                    <circle key={pt.period} cx={pointX(i, points.length, w)} cy={h - (pt[m] / top) * h} r={i === active ? 4.5 : 2.5} style={{ fill: i === active ? SERIES[m].color : "var(--color-surface)", stroke: SERIES[m].color }} strokeWidth={2} />
                  ))}
                </g>
              ))}
            </g>
          </svg>
        )}
        {p && (
          <div className="pt-tip" style={{ left: tipLeft, "--pt-shift": active! > points.length / 2 ? "-100%" : "0%" } as CSSProperties} aria-live="polite">
            <b>{interval === "day" ? `Ngày ${periodLabel(p.period)}` : `Tháng ${periodLabel(p.period)}`}</b>
            {shown.map((m) => <span key={m}><i style={{ background: SERIES[m].color }} />{ACTIVITY_METRIC_LABEL[m]}: <b>{p[m]}</b></span>)}
          </div>
        )}
      </div>
    </div>
  );
}

type ChannelMetric = "clicks" | "visitors" | "addToCart" | "checkoutStarts";
const CHANNEL_METRICS: ChannelMetric[] = ["clicks", "visitors", "addToCart", "checkoutStarts"];
type Slice = { name: string; value: number };

/** Biểu đồ tròn: mỗi kênh (mạng xã hội) chiếm bao nhiêu phần của một chỉ số. Kèm bảng số đầy đủ theo kênh. */
export function ChannelDonut({ rows }: { rows: ChannelRow[] }) {
  const [metric, setMetric] = useState<ChannelMetric>("clicks");
  const [hover, setHover] = useState<string | null>(null);
  const [reveal, revealed] = useReveal<HTMLDivElement>();
  const items = topWithOther<Slice>(
    rows.map((r) => ({ name: channelName(r.channelCode), value: r[metric] })).filter((s) => s.value > 0),
    (s) => s.value, MAX_SLICES - 1, (rest) => ({ name: "Kênh khác", value: rest.reduce((n, s) => n + s.value, 0) }),
  );
  const total = items.reduce((n, s) => n + s.value, 0);
  const slices = donutSlices(items, (s) => s.value, 90, 90, 86, 54);

  return (
    <div className="pt-chart">
      <div className="pt-legend" role="group" aria-label="Chọn chỉ số">
        {CHANNEL_METRICS.map((m) => <button key={m} type="button" className={`ad-btn small${metric === m ? " primary" : ""}`} aria-pressed={metric === m} onClick={() => setMetric(m)}>{ACTIVITY_METRIC_LABEL[m]}</button>)}
      </div>
      {total === 0 ? <p className="ad-muted">Chưa có {ACTIVITY_METRIC_LABEL[metric].toLowerCase()} nào trong khoảng này.</p> : (
        <div className="pt-donut" ref={reveal} data-reveal={revealAttr(revealed)}>
          <svg viewBox="0 0 180 180" width="180" height="180" role="img" aria-label={`Tỷ lệ ${ACTIVITY_METRIC_LABEL[metric].toLowerCase()} theo kênh: ${slices.map((s) => `${s.item.name} ${percent(s.share)}`).join(", ")}`}>
            {slices.map((s, i) => (
              <path key={s.item.name} d={s.path} style={{ "--i": i, fill: SLICE_COLORS[i % SLICE_COLORS.length], opacity: hover && hover !== s.item.name ? 0.35 : 1 } as CSSProperties} stroke="var(--color-surface)" strokeWidth={2} onPointerEnter={() => setHover(s.item.name)} onPointerLeave={() => setHover(null)} />
            ))}
            <text x="90" y="86" textAnchor="middle" className="pt-donut-total">{total}</text>
            <text x="90" y="106" textAnchor="middle" className="pt-axis">{ACTIVITY_METRIC_LABEL[metric].toLowerCase()}</text>
          </svg>
          <ul className="pt-donut-legend">
            {slices.map((s, i) => (
              <li key={s.item.name} style={{ "--i": i } as CSSProperties} className={hover === s.item.name ? "is-hover" : undefined} onPointerEnter={() => setHover(s.item.name)} onPointerLeave={() => setHover(null)}>
                <i style={{ background: SLICE_COLORS[i % SLICE_COLORS.length] }} />
                <span>{s.item.name}</span>
                <b>{s.value}</b>
                <small>{percent(s.share)}</small>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export interface ProductBar {
  productId: string; views: number; addToCart: number;
  /** null: chưa tải xong hoặc không tìm thấy sản phẩm. */
  name: string | null; slug: string | null; availability: ProductAvailability | null;
}

/**
 * Biểu đồ cột nằm ngang (dễ đọc tên sản phẩm dài): lượt xem và lượt thêm giỏ của từng sản phẩm.
 * Tên dài tối đa 2 dòng, rê chuột thấy tên đầy đủ. Sản phẩm đã ẩn/xóa vẫn hiện, kèm nhãn trạng thái, không có link.
 * Không có "Bắt đầu thanh toán" vì sự kiện đó không gắn với sản phẩm nào.
 */
export function ProductBars({ items, namesLoading }: { items: ProductBar[]; namesLoading: boolean }) {
  const top = Math.max(1, ...items.flatMap((p) => [p.views, p.addToCart]));
  const pct = (v: number) => `${v > 0 ? Math.max(2, (v / top) * 100) : 0}%`;
  const [reveal, revealed] = useReveal<HTMLOListElement>();
  return (
    <div className="pt-chart">
      <div className="pt-legend" aria-hidden="true">
        <span className="pt-legend-item"><i className="pt-swatch is-views" />Xem sản phẩm</span>
        <span className="pt-legend-item"><i className="pt-swatch is-cart" />Thêm vào giỏ</span>
      </div>
      <ol className="pt-bars" ref={reveal} data-reveal={revealAttr(revealed)}>
        {items.map((p, n) => {
          const name = p.name ?? (namesLoading ? "Đang tải tên sản phẩm…" : "Không tìm thấy sản phẩm");
          return (
            <li key={p.productId} style={{ "--i": n } as CSSProperties}>
              <div className="pt-bars-head">
                {p.slug && p.availability === "ACTIVE"
                  ? <Link className="ad-link pt-bars-name" to={`/products/${p.slug}`} target="_blank" rel="noopener" title={name}>{name}</Link>
                  : <span className={`pt-bars-name${p.name ? "" : " is-unknown"}`} title={name}>{name}</span>}
                {p.availability && p.availability !== "ACTIVE" && <span className={`pt-badge is-${p.availability.toLowerCase()}`}>{PRODUCT_AVAILABILITY_LABEL[p.availability]}</span>}
              </div>
              <div className="pt-bars-track" role="img" aria-label={`${name}: ${p.views} lượt xem, ${p.addToCart} lượt thêm vào giỏ`}>
                <div className="pt-bars-row"><span className="pt-bars-fill is-views" style={{ width: pct(p.views) }} /><b>{p.views}</b></div>
                <div className="pt-bars-row"><span className="pt-bars-fill is-cart" style={{ width: pct(p.addToCart) }} /><b>{p.addToCart}</b></div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
