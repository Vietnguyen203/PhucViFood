import { axisLabelIndexes, DATE_LABEL_SPACE } from "../lib/charts";
import { useWidth } from "../lib/useWidth";
import { revealAttr, useReveal } from "../lib/useReveal";
import type { CSSProperties } from "react";

export interface Column { key: string; label: string; heightPct: number; title: string }

/**
 * Biểu đồ cột theo mốc thời gian (admin và CTV). Nhãn trục nằm ở hàng riêng dưới các cột, ghi đầy đủ (dd/mm/yyyy hoặc mm/yyyy),
 * thưa dần theo bề rộng khung để không bị cắt hay chồng chữ. Rê chuột lên cột để xem số (title).
 */
export function ColumnChart({ columns, label, labelSpace }: { columns: Column[]; label: string; labelSpace?: number }) {
  const [box, width] = useWidth<HTMLDivElement>();
  const [reveal, shown] = useReveal<HTMLDivElement>();
  const space = labelSpace ?? DATE_LABEL_SPACE;
  const labeled = axisLabelIndexes(columns.length, width, space);
  const n = columns.length;
  // Nhãn sát mép (tâm cột cách mép chưa tới nửa bề rộng nhãn) thì căn theo mép để không tràn ra ngoài khung.
  const edge = (i: number) => {
    const center = ((i + 0.5) / n) * width;
    return center < space / 2 ? "is-first" : width - center < space / 2 ? "is-last" : undefined;
  };
  return (
    <div className="ad-colchart" ref={box}>
      <div className="ad-chart" role="img" aria-label={label} ref={reveal} data-reveal={revealAttr(shown)}>
        {columns.map((c, i) => (
          <div className="ad-bar" key={c.key} title={c.title}>
            <div className="ad-bar-fill" style={{ height: `${c.heightPct}%`, "--i": i } as CSSProperties} />
          </div>
        ))}
      </div>
      <div className="ad-chart-axis" aria-hidden="true">
        {width > 0 && columns.map((c, i) => labeled.has(i) && (
          <span key={c.key} className={n > 1 ? edge(i) : undefined} style={{ left: `${((i + 0.5) / n) * 100}%` }}>{c.label}</span>
        ))}
      </div>
    </div>
  );
}
