import { useState } from "react";
import { Link } from "react-router";
import { compactVnd, formatVnd } from "../lib/money";
import { useAsync } from "../lib/useAsync";
import { PERIOD_KINDS, periodOf, type PeriodKind } from "../lib/admin/report";
import {
  channelSlices, groupSources, mergeSources, RANK_FIELD_LABEL, RANK_FIELDS, RANK_GROUP_LABEL, rankSources, rankValue, SOURCE_METRIC_LABEL, sourceTotals, teamBars,
  type RankField, type RankGroup, type SourceActivity, type SourceGroup, type SourceMetric, type SourceOrders,
} from "../lib/admin/sources";
import { useAdmin } from "./AdminContext";
import { useAffiliateMap } from "./useAffiliateMap";
import { chartColor, DonutChart, StackedBarChart } from "./ReportCharts";
import { ErrorBox, Loading } from "./ui";

interface Report<T> { range: { from: string; to: string }; rows: T[] }

/** Link kênh chính CTV khai lúc đăng ký (Facebook, TikTok...): mở tab mới, không gửi thông tin trang admin. */
function SocialLink({ url }: { url?: string | null }) {
  if (!url || !/^https?:\/\//i.test(url)) return null;
  let host = url;
  try { host = new URL(url).hostname.replace(/^www\./, ""); } catch { /* giữ nguyên chuỗi */ }
  return <a className="ad-link" href={url} target="_blank" rel="noopener noreferrer nofollow">Kênh chính: {host} ↗</a>;
}

/**
 * Nguồn đơn hàng: mỗi CTV/team (một tài khoản CTV) và kênh mạng xã hội của link khách bấm, với hoạt động (lượt bấm, xem, thêm giỏ)
 * tách riêng khỏi đơn và doanh thu. Khách tự vào web (không qua link CTV) tách theo nguồn web tự nhận (Google, Facebook, gõ thẳng...).
 */
export default function SourcesPage() {
  const { adm } = useAdmin();
  // Kỳ xem: Ngày / Tuần / Tháng, mũi tên để lùi (tiến) từng kỳ; mặc định tháng này.
  const [kind, setKind] = useState<PeriodKind>("month");
  const [offset, setOffset] = useState(0);
  const period = periodOf(kind, offset);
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
  const [group, setGroup] = useState<RankGroup>("row");
  const ranked = rankSources(groupSources(rows, group), rankBy);
  const fmtField = (f: RankField, v: number) => (f === "revenue" ? formatVnd(v) : String(v));

  const teamName = (affiliateId: string) => affiliates.data?.get(affiliateId)?.fullName ?? (affiliates.loading ? "Đang tải..." : "CTV không còn trong danh sách");
  /** Tên dòng dùng trong câu tóm tắt. */
  const rowName = (g: SourceGroup) =>
    group === "channel" ? g.label : !g.affiliateId ? `Khách tự vào web${group === "row" ? ` · ${g.label}` : ""}` : `${teamName(g.affiliateId)}${group === "row" ? ` · ${g.label}` : ""}`;
  const leaders = ranked.filter((g) => g.rank === 1);

  const who = (r: Pick<SourceGroup, "affiliateId">) => {
    if (!r.affiliateId) return <><b>Khách tự vào web</b><div className="ad-muted">Không qua link CTV, tách theo nguồn web tự nhận</div></>;
    const a = affiliates.data?.get(r.affiliateId);
    return (
      <>
        <b>{teamName(r.affiliateId)}</b>
        {a && <div className="ad-muted">Mã {a.referralCode}</div>}
        <div><SocialLink url={a?.socialUrl} /></div>
      </>
    );
  };

  return (
    <>
      <div className="ad-head"><h1>Nguồn đơn hàng</h1></div>
      <p className="ad-muted">Đơn và lượt tương tác đến từ link của team/CTV nào, trên mạng xã hội nào. Mỗi team là một tài khoản CTV; kênh lấy theo link CTV tạo (vd link gắn kênh Facebook). Khách tự vào web được tách theo nguồn web tự nhận (Google, Facebook, gõ thẳng...).</p>
      <div className="ad-sources-period">
        <div className="ad-sources-metric" role="group" aria-label="Kỳ xem">
          {PERIOD_KINDS.map((k) => (
            <button key={k.key} type="button" className={`ad-btn small${kind === k.key ? " primary" : ""}`} aria-pressed={kind === k.key} onClick={() => { setKind(k.key); setOffset(0); }}>{k.label}</button>
          ))}
        </div>
        <div className="ad-sources-step">
          <button type="button" className="ad-btn small" aria-label="Kỳ trước" onClick={() => setOffset((o) => o - 1)}>‹</button>
          <span className="ad-sources-period-label" aria-live="polite">{period.label}</span>
          <button type="button" className="ad-btn small" aria-label="Kỳ sau" disabled={offset >= 0} onClick={() => setOffset((o) => Math.min(0, o + 1))}>›</button>
          {offset < 0 && <button type="button" className="ad-btn small" onClick={() => setOffset(0)}>Về hiện tại</button>}
        </div>
      </div>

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
              {metric === "clicks" && <p className="ad-muted">Chỉ gồm khách qua link CTV (khách tự vào không có lượt bấm link).</p>}
            </section>
            <section className="ad-card ad-chart-card">
              <h2>Từng team / CTV theo kênh</h2>
              <StackedBarChart bars={bars} legend={slices.filter((c) => teamKeys.has(c.key))} colorOf={colorOf} label={`${SOURCE_METRIC_LABEL[metric]} của từng team, chia theo kênh`}
                format={fmt} empty={`Chưa có team/CTV nào có ${SOURCE_METRIC_LABEL[metric].toLowerCase()} trong khoảng này.`} />
              <p className="ad-muted">Mỗi thanh là một team/CTV, chia màu theo kênh họ bán (cùng màu với biểu đồ bên cạnh).</p>
            </section>
          </div>
          <h2 style={{ marginTop: 18 }}>Chi tiết và xếp hạng</h2>
          <p className="ad-muted">Sáu cột đầu là <b>hoạt động</b> (lượt vào, lượt bấm, xem, thêm giỏ; không phải hoa hồng), hai cột cuối là <b>đơn hợp lệ và doanh thu</b>. Bấm tiêu đề cột để xếp hạng theo cột đó.</p>
          <div className="ad-sources-rank">
            <div className="ad-sources-metric" role="group" aria-label="Xếp hạng theo đơn vị">
              <span className="ad-muted">So sánh theo</span>
              {(Object.keys(RANK_GROUP_LABEL) as RankGroup[]).map((k) => (
                <button key={k} type="button" className={`ad-btn small${group === k ? " primary" : ""}`} aria-pressed={group === k} onClick={() => setGroup(k)}>{RANK_GROUP_LABEL[k]}</button>
              ))}
            </div>
            <label className="ad-field ad-sources-rankby">
              <span className="ad-muted">Xếp hạng theo</span>
              <select value={rankBy} onChange={(e) => setRankBy(e.target.value as RankField)}>
                {RANK_FIELDS.map((f) => <option key={f} value={f}>{RANK_FIELD_LABEL[f]}</option>)}
              </select>
            </label>
          </div>
          <p role="status" className="ad-sources-leader">
            {leaders.length === 0
              ? <>Chưa có {group === "channel" ? "kênh" : group === "team" ? "team/CTV" : "nguồn"} nào có {RANK_FIELD_LABEL[rankBy].toLowerCase()} trong khoảng này.</>
              : <>Cao nhất theo <b>{RANK_FIELD_LABEL[rankBy]}</b>: {leaders.slice(0, 3).map((g) => rowName(g)).join(", ")}{leaders.length > 3 ? ` và ${leaders.length - 3} dòng khác` : ""} ({fmtField(rankBy, leaders[0][rankBy])}).</>}
          </p>
        <div className="ad-table-wrap">
          <table className="ad-table ad-sources">
            <thead>
              <tr>
                <th className="num ad-sources-rankcol">Hạng</th>
                <th>{group === "channel" ? "Kênh / nguồn" : "Team / CTV"}</th><th>{group === "channel" ? "Gồm" : group === "team" ? "Các kênh" : "Kênh"}</th>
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
                  <td>{group === "channel" ? <b>{g.label}</b> : who(g)}</td>
                  <td>
                    {group === "channel" ? <span className="ad-muted">{g.detail}</span> : g.label}
                    {g.viaCode > 0 && <div className="ad-muted">{g.viaCode} đơn nhập mã lúc đặt</div>}
                  </td>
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
                <td /><td><b>Tổng cộng</b></td><td />
                {RANK_FIELDS.map((f) => <td key={f} className={`num${f === "orders" ? " ad-sources-money" : ""}`}>{f === "orders" || f === "revenue" ? <b>{fmtField(f, totals[f])}</b> : fmtField(f, totals[f])}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
        </>
      )}
      <p className="ad-muted">
        Hoạt động tính theo lúc xảy ra; đơn tính theo ngày đặt, không gồm đơn hủy hay hoàn trả (giờ Việt Nam). "Lượt vào" là mỗi lần khách mở web (im lặng quá 30 phút hoặc đến từ nguồn khác thì tính lượt mới); "Người xem" đếm riêng trong từng dòng (khi gộp theo team hay kênh là tổng các dòng, một người có thể được đếm nhiều lần). Hạng: bằng nhau thì cùng hạng; dòng bằng 0 không xếp hạng.
        Lượt vào và hoạt động của khách tự vào chỉ có từ khi tính năng này chạy; đơn cũ của khách tự vào hiện là "Chưa ghi nguồn".
        Muốn biết kênh của từng đơn, CTV/team tạo link riêng cho mỗi mạng xã hội ở mục <b>Link giới thiệu</b>. Xem từng đơn ở <Link className="ad-link" to="/admin/orders">Đơn hàng</Link>.
      </p>
    </>
  );
}
