import { useState } from "react";
import { PERIOD_KINDS, periodOf, type PeriodKind } from "../lib/admin/report";

/** Kỳ đang xem (loại kỳ + số kỳ lùi lại) và khoảng ngày tương ứng; đổi loại kỳ thì về kỳ hiện tại. */
export function usePeriod(initial: PeriodKind = "month") {
  const [kind, setKindState] = useState<PeriodKind>(initial);
  const [offset, setOffset] = useState(0);
  return {
    kind, offset, period: periodOf(kind, offset),
    setKind: (k: PeriodKind) => { setKindState(k); setOffset(0); },
    step: (d: number) => setOffset((o) => Math.min(0, o + d)),
    reset: () => setOffset(0),
  };
}

/**
 * Bộ chọn kỳ dùng chung cho các trang số liệu (admin và CTV): Ngày / Tuần / Tháng / Năm, mũi tên ‹ › lùi / tiến từng kỳ,
 * nút "Về hiện tại" khi đang xem kỳ cũ. Kỳ hiện tại tính đến hôm nay, không tiến quá kỳ hiện tại.
 */
export function PeriodPicker({ state, spaced }: { state: ReturnType<typeof usePeriod>; /** Đặt giữa trang (không ngay dưới tiêu đề): thêm khoảng cách phía trên. */ spaced?: boolean }) {
  const { kind, offset, period, setKind, step, reset } = state;
  return (
    <div className={`ad-period${spaced ? " is-spaced" : ""}`}>
      <div className="pt-period-tabs" role="group" aria-label="Loại kỳ">
        {PERIOD_KINDS.map((k) => (
          <button key={k.key} type="button" className={kind === k.key ? "on" : undefined} aria-pressed={kind === k.key} onClick={() => setKind(k.key)}>{k.label}</button>
        ))}
      </div>
      <div className="ad-period-step">
        <button type="button" className="ad-btn small" aria-label="Kỳ trước" onClick={() => step(-1)}>‹</button>
        <span className="ad-period-label" aria-live="polite">{period.label}</span>
        <button type="button" className="ad-btn small" aria-label="Kỳ sau" disabled={offset >= 0} onClick={() => step(1)}>›</button>
        {offset < 0 && <button type="button" className="ad-btn small" onClick={reset}>Về hiện tại</button>}
      </div>
    </div>
  );
}
