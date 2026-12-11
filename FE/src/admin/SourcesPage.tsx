import { useState } from "react";
import { compactVnd, formatVnd } from "../lib/money";
import { useAsync } from "../lib/useAsync";
import {
  channelSlices, groupSources, mergeSources, RANK_FIELD_LABEL, RANK_FIELDS, rankSources, rankValue, sourceChildren, SOURCE_METRIC_LABEL, sourceTotals, teamBars,
  type RankField, type SourceActivity, type SourceGroup, type SourceMetric, type SourceOrders,
} from "../lib/admin/sources";
import { useAdmin } from "./AdminContext";
import { useAffiliateMap } from "./useAffiliateMap";
import { chartColor, DonutChart, StackedBarChart } from "./ReportCharts";
import { ErrorBox, Loading, Modal } from "./ui";
import { PeriodPicker, usePeriod } from "./PeriodPicker";
import { AffiliateDetailModal } from "./AffiliateDetailModal";

interface Report<T> { range: { from: string; to: string }; rows: T[] }

/**
 * Nguồn đơn hàng: mỗi CTV/team (một tài khoản CTV) và kênh mạng xã hội của link khách bấm, với hoạt động (lượt bấm, xem, thêm giỏ)
 * tách riêng khỏi đơn và doanh thu. Khách tự vào web (không qua link CTV) tách theo nguồn web tự nhận (Google, Facebook, gõ thẳng...).
 */
export default function SourcesPage() {
  const { adm } = useAdmin();
  // Kỳ xem: Ngày / Tuần / Tháng, mũi tên để lùi (tiến) từng kỳ; mặc định tháng này.
  const periodState = usePeriod("month");
  const { period } = periodState;
  const q = `from=${period.from}&to=${period.to}`;
  const report = useAsync(async (signal) => {
    const [activity, orders] = await Promise.all([
      adm<Report<SourceActivity>>(`/traffic-sources?${q}`, { signal }),
      adm<Report<SourceOrders>>(`/orders/sources?${q}`, { signal }),
    ]);
    return mergeSources(activity.data.rows, orders.data.rows);
  }, [q]);
  const affiliates = useAffiliateMap();
  const rows = report.data ?? [];
  const totals = sourceTotals(rows);
  const [metric, setMetric] = useState<SourceMetric>("revenue");
  const fmt = metric === "revenue" ? formatVnd : String;
  // Thứ tự kênh của biểu đồ tròn quyết định màu, dùng lại cho thanh của từng team để cùng kênh cùng màu.
  const slices = channelSlices(rows, metric);
  const order = slices.map((c) => c.key);
  const colorOf = (key: string) => chartColor(order.indexOf(key));
  const bars = teamBars(rows, metric, order).map((t) => {
    const a = affiliates.data?.get(t.affiliateId);
    return { key: t.affiliateId, name: a?.fullName ?? "CTV không còn trong danh sách", sub: `${t.segments.length} kênh`, total: t.total, segments: t.segments };
  });
  const metricTotal = slices.reduce((n, c) => n + c.value, 0);
  // Chú thích của biểu đồ team chỉ gồm các kênh có trong thanh (không gồm nguồn của khách tự vào).
  const teamKeys = new Set(bars.flatMap((b) => b.segments.map((s) => s.key)));

  const [rankBy, setRankBy] = useState<RankField>("revenue");
  // Mỗi team/CTV (và "Khách tự vào web") một dòng; bấm tên để mở phiếu: thông tin CTV và số liệu từng kênh / nguồn trong kỳ.
  const ranked = rankSources(groupSources(rows, "team"), rankBy);
  // Phiếu đang mở: id CTV, "" là khách tự vào web, null là không mở.
  const [card, setCard] = useState<string | null>(null);
  const fmtField = (f: RankField, v: number) => (f === "revenue" ? formatVnd(v) : String(v));

  const teamName = (affiliateId: string) => affiliates.data?.get(affiliateId)?.fullName ?? (affiliates.loading ? "Đang tải..." : "CTV không còn trong danh sách");
  const who = (r: Pick<SourceGroup, "affiliateId">) => {
    if (!r.affiliateId) return <button type="button" className="ad-link ad-sources-name" onClick={() => setCard("")}>Khách tự vào web</button>;
    const id = r.affiliateId;
    const a = affiliates.data?.get(id);
    return (
      <>
        {a ? <button type="button" className="ad-link ad-sources-name" onClick={() => setCard(id)}>{teamName(id)}</button> : <b>{teamName(id)}</b>}
        {a && <div className="ad-muted">Mã {a.referralCode}</div>}
      </>
    );
  };
  const cardAff = card ? affiliates.data?.get(card) : undefined;
  const cardRow = card !== null ? ranked.find((g) => g.key === card) : undefined;
  /** Bảng từng kênh (CTV) hoặc từng nguồn (khách tự vào web) của dòng đang mở, trong kỳ đang xem. */
  const cardBody = () => {
    const direct = card === "";
    return (
      <>
        <h3 className="ad-aff-period">Số liệu {period.label.charAt(0).toLowerCase() + period.label.slice(1)}</h3>
        {cardRow ? (
          <div className="ad-aff-channels">
            <table className="ad-mini-table">
              <thead><tr><th>{direct ? "Nguồn" : "Kênh"}</th><th className="num">{direct ? "Lượt vào" : "Lượt bấm link"}</th><th className="num">Số đơn</th><th className="num">Doanh thu</th></tr></thead>
              <tbody>
                {sourceChildren(rows, cardRow.key, "revenue").map((c) => (
                  <tr key={c.key}><td>{c.label}</td><td className="num">{direct ? c.visits : c.clicks}</td><td className="num">{c.orders}</td><td className="num">{formatVnd(c.revenue)}</td></tr>
                ))}
                <tr className="is-total"><td><b>Tổng</b></td><td className="num">{direct ? cardRow.visits : cardRow.clicks}</td><td className="num"><b>{cardRow.orders}</b></td><td className="num"><b>{formatVnd(cardRow.revenue)}</b></td></tr>
              </tbody>
            </table>
          </div>
        ) : <p className="ad-muted">Chưa có hoạt động hay đơn trong kỳ này.</p>}
      </>
    );
  };

  return (
    <>
      <div className="ad-head"><h1>Nguồn đơn hàng</h1></div>
      <PeriodPicker state={periodState} />

      <ErrorBox error={report.error} onRetry={report.reload} />
      <Loading loading={report.loading && !report.data} empty={!report.loading && !report.error && rows.length === 0} />
      {rows.length > 0 && (
        <>
          <div className="ad-sources-metric" role="group" aria-label="Chỉ số của biểu đồ">
            <h2>Biểu đồ</h2>
            {(Object.keys(SOURCE_METRIC_LABEL) as SourceMetric[]).map((m) => (
              <button key={m} type="button" className={`ad-btn small${metric === m ? " primary" : ""}`} aria-pressed={metric === m} onClick={() => setMetric(m)}>{SOURCE_METRIC_LABEL[m]}</button>
            ))}
          </div>
          <div className="ad-cols">
            <section className="ad-card ad-chart-card">
              <h2>Theo mạng xã hội</h2>
              <DonutChart label={`${SOURCE_METRIC_LABEL[metric]} theo mạng xã hội`} center={metric === "revenue" ? compactVnd(metricTotal) : String(metricTotal)}
                centerSub={SOURCE_METRIC_LABEL[metric].toLowerCase()} format={fmt} empty={`Chưa có ${SOURCE_METRIC_LABEL[metric].toLowerCase()} trong khoảng này.`}
                items={slices.filter((c) => c.value > 0).map((c) => ({ key: c.key, name: c.name, value: c.value, sub: `${c.orders} đơn · ${c.visits} lượt vào` }))} />
            </section>
            <section className="ad-card ad-chart-card">
              <h2>Từng team / CTV theo kênh</h2>
              <StackedBarChart bars={bars} legend={slices.filter((c) => teamKeys.has(c.key))} colorOf={colorOf} label={`${SOURCE_METRIC_LABEL[metric]} của từng team, chia theo kênh`}
                format={fmt} empty={`Chưa có team/CTV nào có ${SOURCE_METRIC_LABEL[metric].toLowerCase()} trong khoảng này.`} />
            </section>
          </div>
          <div className="ad-sources-rank">
            <h2>Chi tiết và xếp hạng</h2>
            <label className="ad-field ad-sources-rankby">
              <span className="ad-muted">Xếp hạng theo</span>
              <select value={rankBy} onChange={(e) => setRankBy(e.target.value as RankField)}>
                {RANK_FIELDS.map((f) => <option key={f} value={f}>{RANK_FIELD_LABEL[f]}</option>)}
              </select>
            </label>
          </div>
        <div className="ad-table-wrap">
          <table className="ad-table ad-sources">
            <thead>
              <tr>
                <th className="num ad-sources-rankcol">Hạng</th>
                <th>Team / CTV</th>
                {RANK_FIELDS.map((f) => (
                  <th key={f} className={`num${f === "orders" ? " ad-sources-money" : ""}`} aria-sort={rankBy === f ? "descending" : undefined}>
                    <button type="button" className={`ad-sort${rankBy === f ? " active" : ""}`} onClick={() => setRankBy(f)} title={`Xếp hạng theo ${RANK_FIELD_LABEL[f].toLowerCase()}`}>
                      {RANK_FIELD_LABEL[f]}{rankBy === f && <span aria-hidden="true"> ▼</span>}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ranked.map((g) => (
                <tr key={g.key} className={g.rank === 1 ? "ad-sources-top" : undefined}>
                  <td className="num ad-sources-rankcol">{g.rank ?? <span className="ad-muted" title="Chưa có số liệu ở cột đang xếp">—</span>}</td>
                  <td>{who(g)}</td>
                  {RANK_FIELDS.map((f) => {
                    const v = rankValue(g, f);
                    const cls = `num${f === "orders" ? " ad-sources-money" : ""}${rankBy === f ? " ad-sources-sorted" : ""}`;
                    return v === null
                      ? <td key={f} className={`${cls} ad-muted`} title="Khách tự vào không bấm link CTV">—</td>
                      : <td key={f} className={cls}>{fmtField(f, v)}</td>;
                  })}
                </tr>
              ))}
              <tr className="ad-sources-total">
                <td /><td><b>Tổng cộng</b></td>
                {RANK_FIELDS.map((f) => <td key={f} className={`num${f === "orders" ? " ad-sources-money" : ""}`}>{f === "orders" || f === "revenue" ? <b>{fmtField(f, totals[f])}</b> : fmtField(f, totals[f])}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
        </>
      )}
      {cardAff && <AffiliateDetailModal a={cardAff} onClose={() => setCard(null)}>{cardBody()}</AffiliateDetailModal>}
      {card === "" && <Modal title="Khách tự vào web" onClose={() => setCard(null)}><p className="ad-muted">Khách không qua link CTV, tách theo nguồn web tự nhận.</p>{cardBody()}</Modal>}
    </>
  );
}
