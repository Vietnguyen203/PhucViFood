import { useState } from "react";
import { Link } from "react-router";
import { formatVnd } from "../lib/money";
import { useAsync } from "../lib/useAsync";
import { COMMISSION_STATUS_LABEL } from "../lib/admin/types";
import { chartBars } from "../lib/admin/dashboard";
import type { AdminCommission } from "../lib/admin/types";
import { OVERVIEW_PERIODS, commissionsByMonth, commissionsByRange, periodRange, periodText, rangeToQuery, type CommissionSummary, type OverviewPeriod } from "../lib/partner";
import { ActivitySection } from "./ActivitySection";
import { useAdmin } from "../admin/AdminContext";
import { ErrorBox, Loading, fmtBps } from "../admin/ui";
import { ColumnChart } from "../admin/ColumnChart";
import { usePartner } from "./partnerContext";
import { TeamPeriodSummary } from "./TeamCommissionPage";


export default function OverviewPage() {
  const { profile } = usePartner();
  const { adm } = useAdmin();
  // Khoảng xem chung cho hoa hồng phát sinh và hoạt động link: Ngày (hôm nay), Tháng (tháng này), Năm (12 tháng).
  const [period, setPeriod] = useState<OverviewPeriod>("month");
  const range = periodRange(period);
  const label = periodText(period);
  const summary = useAsync(async (signal) => (await adm<CommissionSummary>("/me/commissions/summary", { signal })).data, []);

  // Hoa hồng phát sinh trong khoảng (tối đa 100 khoản mới nhất trong khoảng; đủ cho biểu đồ của một CTV).
  const daily = useAsync(async (signal) => {
    const q = rangeToQuery({ kind: "custom", ...range });
    if ("error" in q) throw new Error(q.error);
    return (await adm<AdminCommission[]>(`/me/commissions?pageSize=100&sort=-createdAt&filter[createdAt][gte]=${encodeURIComponent(q.from)}&filter[createdAt][lt]=${encodeURIComponent(q.to)}`, { signal })).data;
  }, [range.from, range.to]);
  const points = daily.data ? (period === "year" ? commissionsByMonth(daily.data, range.from, range.to) : commissionsByRange(daily.data, range.from, range.to)) : [];
  // Theo tháng thì nhãn cột là mm/yyyy; theo ngày giữ dd/mm/yyyy.
  const bars = chartBars(points).map((b) => (period === "year" ? { ...b, label: `${b.date.slice(5, 7)}/${b.date.slice(0, 4)}` } : b));
  const total = points.reduce((t, p) => ({ count: t.count + p.orders, amount: t.amount + p.revenue }), { count: 0, amount: 0 });
  const s = summary.data;

  // Team CTV: hoa hồng theo kỳ, không có hoa hồng từng đơn.
  if (profile.isTeam) {
    return (
      <>
        <div className="ad-head"><h1>Xin chào, {profile.fullName}</h1><span className="ad-muted">Mã giới thiệu: <b>{profile.referralCode}</b> · Team CTV, hoa hồng theo kỳ</span></div>
        <h2>Hoa hồng theo kỳ</h2>
        <TeamPeriodSummary />
        <div className="pt-period">
          <div className="pt-period-tabs" role="group" aria-label="Khoảng thời gian thống kê">
            {OVERVIEW_PERIODS.map((p) => (
              <button key={p.key} type="button" className={period === p.key ? "on" : undefined} aria-pressed={period === p.key} onClick={() => setPeriod(p.key)}>{p.label}</button>
            ))}
          </div>
          <span className="pt-period-text">{label}</span>
        </div>
        <ActivitySection from={range.from} to={range.to} />
      </>
    );
  }

  return (
    <>
      <div className="ad-head"><h1>Xin chào, {profile.fullName}</h1><span className="ad-muted">Mã giới thiệu: <b>{profile.referralCode}</b> · Hoa hồng {profile.commissionRateBps != null ? fmtBps(profile.commissionRateBps) : "mặc định"}</span></div>

      <h2>Hoa hồng</h2>
      <ErrorBox error={summary.error} onRetry={summary.reload} />
      <Loading loading={summary.loading && !s} />
      {s && (
        <div className="ad-cols" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))" }}>
          <div className="ad-card"><div className="ad-muted">Có thể nhận đợt tới</div><h1 style={{ margin: "4px 0" }}>{formatVnd(s.payable)}</h1><small className="ad-muted">Hoa hồng đã xác nhận, chờ chi trả</small></div>
          {(["ESTIMATED", "PAID"] as const).map((k) => (
            <div className="ad-card" key={k}><div className="ad-muted">{COMMISSION_STATUS_LABEL[k]}</div><h1 style={{ margin: "4px 0" }}>{formatVnd(s.byStatus[k]?.amount ?? 0)}</h1><small className="ad-muted">{s.byStatus[k]?.count ?? 0} đơn</small></div>
          ))}
          {s.pendingAdjustments.count > 0 && (
            <div className="ad-card"><div className="ad-muted">Khoản trừ chờ</div><h1 style={{ margin: "4px 0", color: "#c0392b" }}>−{formatVnd(s.pendingAdjustments.amount)}</h1><small className="ad-muted">Đơn hoàn sau khi đã chi, trừ vào đợt tới. <Link className="ad-link" to="/affiliate/account/payouts">Xem</Link></small></div>
          )}
        </div>
      )}

      <div className="pt-period">
        <div className="pt-period-tabs" role="group" aria-label="Khoảng thời gian thống kê">
          {OVERVIEW_PERIODS.map((p) => (
            <button key={p.key} type="button" className={period === p.key ? "on" : undefined} aria-pressed={period === p.key} onClick={() => setPeriod(p.key)}>{p.label}</button>
          ))}
        </div>
        <span className="pt-period-text">{label}</span>
      </div>

      <div className="ad-card" style={{ marginTop: 12 }}>
        <div className="ad-head" style={{ marginBottom: 6 }}>
          <h2 style={{ margin: 0 }}>Hoa hồng phát sinh</h2>
          {daily.data && total.count > 0 && <span className="ad-muted">{total.count} khoản · <b>{formatVnd(total.amount)}</b></span>}
        </div>
        <ErrorBox error={daily.error} onRetry={daily.reload} />
        <Loading loading={daily.loading && !daily.data} />
        {daily.data && (total.count === 0
          ? <p className="ad-muted">Chưa có hoa hồng phát sinh {period === "day" ? "hôm nay" : period === "month" ? "trong tháng này" : "trong 12 tháng gần nhất"}.</p>
          : period !== "day" && (
            <ColumnChart label={`Biểu đồ hoa hồng phát sinh, ${label}`} labelSpace={period === "year" ? 60 : undefined}
              columns={bars.map((b) => ({ key: b.date, label: b.label, heightPct: b.heightPct, title: `${b.label}: ${formatVnd(b.revenue)} · ${b.orders} khoản` }))} />
          ))}
        <small className="ad-muted">Không tính hoa hồng đã hủy.{daily.data && daily.data.length >= 100 ? " Chỉ tính 100 khoản mới nhất." : ""}</small>
      </div>

      <ActivitySection from={range.from} to={range.to} />
    </>
  );
}
