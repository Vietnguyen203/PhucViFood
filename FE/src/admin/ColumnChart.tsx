import { axisLabelIndexes } from "../lib/charts";
import { useWidth } from "../lib/useWidth";

export interface Column { key: string; label: string; heightPct: number; title: string }

/**
 * Biểu đồ cột theo mốc thời gian (admin và CTV). Nhãn trục nằm ở hàng riêng dưới các cột, ghi đầy đủ (dd/mm/yyyy hoặc mm/yyyy),
 * thưa dần theo bề rộng khung để không bị cắt hay chồng chữ. Rê chuột lên cột để xem số (title).
 */
export function ColumnChart({ columns, label, labelSpace }: { columns: Column[]; label: string; labelSpace?: number }) {
  const [box, width] = useWidth<HTMLDivElement>();
  const labeled = axisLabelIndexes(columns.length, width, labelSpace);
  const n = columns.length;
  const last = n - 1;
  return (
    <div className="ad-colchart" ref={box}>
      <div className="ad-chart" role="img" aria-label={label}>
        {columns.map((c) => (
          <div className="ad-bar" key={c.key} title={c.title}>
            <div className="ad-bar-fill" style={{ height: `${c.heightPct}%` }} />
          </div>
        ))}
      </div>
      <div className="ad-chart-axis" aria-hidden="true">
        {width > 0 && columns.map((c, i) => labeled.has(i) && (
          <span key={c.key} className={n > 1 && i === 0 ? "is-first" : n > 1 && i === last ? "is-last" : undefined} style={{ left: `${((i + 0.5) / n) * 100}%` }}>{c.label}</span>
        ))}
      </div>
    </div>
  );
}
