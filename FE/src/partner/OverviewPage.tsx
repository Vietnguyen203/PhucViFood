import { useState } from "react";
import { Link } from "react-router";
import { formatVnd } from "../lib/money";
import { useAsync } from "../lib/useAsync";
import { COMMISSION_STATUS_LABEL } from "../lib/admin/types";
import { chartBars } from "../lib/admin/dashboard";
import type { AdminCommission } from "../lib/admin/types";
import { MAX_RANGE_DAYS, commissionsByRange, rangeToQuery, vnToday, type CommissionSummary } from "../lib/partner";
import { addDays, isoToVnDate } from "../lib/dates";
import { DateField } from "../admin/DateField";
import { ActivitySection } from "./ActivitySection";
import { useAdmin } from "../admin/AdminContext";
import { ErrorBox, Loading, fmtBps } from "../admin/ui";
import { ColumnChart } from "../admin/ColumnChart";
import { usePartner } from "./partnerContext";


export default function OverviewPage() {
  const { profile } = usePartner();
  const { adm } = useAdmin();
  // Khoảng ngày chung cho biểu đồ hoa hồng và hoạt động link; mặc định 30 ngày gần nhất (tính cả hôm nay).
  const [draft, setDraft] = useState(() => { const today = vnToday(); return { from: addDays(today, -29), to: today }; });
  const [range, setRange] = useState(draft);
  const draftCheck = rangeToQuery({ kind: "custom", ...draft });
  const rangeError = "error" in draftCheck ? draftCheck.error : null;
  function pick(next: { from: string; to: string }) {
    setDraft(next);
    if (!("error" in rangeToQuery({ kind: "custom", ...next }))) setRange(next);
  }
  const rangeText = `từ ${isoToVnDate(range.from)} đến ${isoToVnDate(range.to)}`;
  const summary = useAsync(async (signal) => (await adm<CommissionSummary>("/me/commissions/summary", { signal })).data, []);

  // Hoa hồng phát sinh trong khoảng (tối đa 100 khoản mới nhất trong khoảng; đủ cho biểu đồ của một CTV).
  const daily = useAsync(async (signal) => {
    const q = rangeToQuery({ kind: "custom", ...range });
    if ("error" in q) throw new Error(q.error);
    return (await adm<AdminCommission[]>(`/me/commissions?pageSize=100&sort=-createdAt&filter[createdAt][gte]=${encodeURIComponent(q.from)}&filter[createdAt][lt]=${encodeURIComponent(q.to)}`, { signal })).data;
  }, [range.from, range.to]);
  const bars = daily.data ? chartBars(commissionsByRange(daily.data, range.from, range.to)) : [];
  const s = summary.data;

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

      <div className="pt-custom pt-range" role="group" aria-labelledby="pt-range-title" style={{ marginTop: 18 }}>
        <strong id="pt-range-title" className="pt-range-title">Khoảng thời gian</strong>
        <label>Từ ngày <DateField value={draft.from} max={draft.to || vnToday()} onChange={(v) => pick({ ...draft, from: v })} required /></label>
        <label>Đến ngày <DateField value={draft.to} min={draft.from} max={vnToday()} onChange={(v) => pick({ ...draft, to: v })} required /></label>
        <small className="ad-muted">Áp dụng cho biểu đồ hoa hồng và hoạt động link bên dưới. Tối đa {MAX_RANGE_DAYS} ngày.</small>
        {rangeError && <p className="ad-error" role="alert">{rangeError}</p>}
      </div>

      <div className="ad-card" style={{ marginTop: 14 }}>
        <div className="ad-head" style={{ marginBottom: 6 }}>
          <h2 style={{ margin: 0 }}>Hoa hồng phát sinh theo ngày</h2>
          <span className="ad-muted">{rangeText}</span>
        </div>
        <ErrorBox error={daily.error} onRetry={daily.reload} />
        <Loading loading={daily.loading && !daily.data} />
        {daily.data && (daily.data.length === 0
          ? <p className="ad-muted">Chưa có hoa hồng phát sinh {rangeText}.</p>
          : (
            <ColumnChart label={`Biểu đồ hoa hồng phát sinh ${rangeText}`}
              columns={bars.map((b) => ({ key: b.date, label: b.label, heightPct: b.heightPct, title: `${b.label}: ${formatVnd(b.revenue)} · ${b.orders} khoản` }))} />
          ))}
        <small className="ad-muted">Không tính hoa hồng đã hủy.{daily.data && daily.data.length >= 100 ? " Chỉ hiển thị 100 khoản mới nhất." : ""}</small>
      </div>

      <ActivitySection from={range.from} to={range.to} />
    </>
  );
}
