import { Link } from "react-router";
import { formatVnd } from "../lib/money";
import { useAsync } from "../lib/useAsync";
import { TEAM_PERIOD_STATUS_LABEL, type TeamPeriod } from "../lib/teamPeriods";
import { useAdmin } from "../admin/AdminContext";
import { Badge, ErrorBox, Loading, fmtBps, fmtDate } from "../admin/ui";

const tone = (s: TeamPeriod["status"]) => (s === "PAID" ? "green" : s === "FINALIZED" ? "amber" : "blue") as "green" | "amber" | "blue";

function useTeamPeriods() {
  const { adm } = useAdmin();
  return useAsync(async (signal) => (await adm<TeamPeriod[]>("/me/team-periods", { signal })).data, []);
}

/** Thẻ kỳ đang chạy (dùng ở Tổng quan và trang Hoa hồng theo kỳ). Kỳ chưa chốt chỉ có doanh thu, không có số tiền. */
function RunningCard({ p }: { p: TeamPeriod }) {
  return (
    <div className="ad-card">
      <div className="ad-muted">Kỳ đang chạy: <b>{p.label}</b> · tỷ lệ {fmtBps(p.rateBps)}</div>
      <h1 style={{ margin: "4px 0" }}>{p.revenue === null ? "—" : formatVnd(p.revenue)}</h1>
      <small className="ad-muted">
        Doanh thu {p.orderCount ?? 0} đơn đã hoàn tất, tính đến hiện tại ({fmtDate(p.periodStart)} – {fmtDate(p.periodEnd)}).
        Hoa hồng được tính khi Phúc Vị chốt kỳ.
      </small>
    </div>
  );
}

/** Tóm tắt cho trang Tổng quan của team: kỳ đang chạy và khoản gần nhất đã chốt. */
export function TeamPeriodSummary() {
  const periods = useTeamPeriods();
  const rows = periods.data ?? [];
  const running = rows.find((p) => p.status === "OPEN" && p.state === "RUNNING");
  const lastDone = rows.find((p) => p.status !== "OPEN");
  return (
    <>
      <ErrorBox error={periods.error} onRetry={periods.reload} />
      <Loading loading={periods.loading && !periods.data} />
      {periods.data && (
        <div className="ad-cols" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
          {running ? <RunningCard p={running} /> : (
            <div className="ad-card"><div className="ad-muted">Kỳ đang chạy</div><p style={{ margin: "6px 0" }}>Phúc Vị chưa đặt tỷ lệ cho kỳ hiện tại.</p></div>
          )}
          {lastDone && (
            <div className="ad-card">
              <div className="ad-muted">Gần nhất đã chốt: <b>{lastDone.label}</b></div>
              <h1 style={{ margin: "4px 0" }}>{formatVnd(lastDone.amount ?? 0)}</h1>
              <small className="ad-muted">{TEAM_PERIOD_STATUS_LABEL[lastDone.status]}{lastDone.paidAt ? ` ngày ${fmtDate(lastDone.paidAt)}` : ""}. <Link className="ad-link" to="/affiliate/account/team-commission">Xem các kỳ</Link></small>
            </div>
          )}
        </div>
      )}
    </>
  );
}

/** Hoa hồng của team CTV theo kỳ: % Phúc Vị đặt từ đầu kỳ × doanh thu đơn đã hoàn tất trong kỳ. */
export default function TeamCommissionPage() {
  const periods = useTeamPeriods();
  const rows = periods.data ?? [];
  const running = rows.find((p) => p.status === "OPEN" && p.state === "RUNNING");
  return (
    <>
      <div className="ad-head"><h1>Hoa hồng theo kỳ</h1></div>
      <p className="ad-muted">
        Team nhận hoa hồng theo tháng, quý hoặc năm: tỷ lệ Phúc Vị đặt từ đầu kỳ × doanh thu các đơn qua link của team <b>đã hoàn tất</b> trong kỳ
        (tiền hàng sau giảm giá, không gồm phí ship). Đơn hủy hoặc hoàn trả không tính. Số tiền có sau khi Phúc Vị chốt kỳ.
      </p>
      <ErrorBox error={periods.error} onRetry={periods.reload} />
      <Loading loading={periods.loading && !periods.data} empty={!periods.loading && !periods.error && rows.length === 0} />
      {rows.some((r) => r.revenueUnavailable) && <p className="ad-error" role="alert">Chưa lấy được doanh thu kỳ đang chạy, vui lòng tải lại sau.</p>}
      {running && <div style={{ marginBottom: 14 }}><RunningCard p={running} /></div>}
      {rows.length > 0 && (
        <div className="ad-table-wrap">
          <table className="ad-table">
            <thead><tr><th>Kỳ</th><th className="num">Tỷ lệ</th><th className="num">Đơn hoàn tất</th><th className="num">Doanh thu</th><th className="num">Hoa hồng</th><th>Trạng thái</th></tr></thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id}>
                  <td><b>{p.label}</b><div className="ad-muted">{fmtDate(p.periodStart)} – {fmtDate(p.periodEnd)}</div></td>
                  <td className="num">{fmtBps(p.rateBps)}</td>
                  <td className="num">{p.state === "UPCOMING" ? "—" : p.orderCount ?? "—"}</td>
                  <td className="num">{p.state === "UPCOMING" || p.revenue === null ? "—" : formatVnd(p.revenue)}</td>
                  <td className="num">{p.amount !== null ? <b>{formatVnd(p.amount)}</b> : <span className="ad-muted">Chưa chốt</span>}</td>
                  <td>
                    <Badge tone={tone(p.status)}>{TEAM_PERIOD_STATUS_LABEL[p.status]}</Badge>
                    {p.status === "OPEN" && <div className="ad-muted">{p.state === "UPCOMING" ? "Chưa tới kỳ" : p.state === "RUNNING" ? "Đang chạy" : "Đã hết kỳ, chờ chốt"}</div>}
                    {p.status === "PAID" && p.paidAt && <div className="ad-muted">Ngày {fmtDate(p.paidAt)}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
