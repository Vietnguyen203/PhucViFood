import { useState } from "react";
import { Link } from "react-router";
import { formatVnd } from "../lib/money";
import { useAsync } from "../lib/useAsync";
import { overviewByTeam, type TeamPeriod } from "../lib/teamPeriods";
import type { AdminAffiliate } from "../lib/admin/types";
import { useAdmin } from "./AdminContext";
import { AffiliateName } from "./AffiliateDetailModal";
import { useAffiliateMap } from "./useAffiliateMap";
import { IconButton } from "./icons";
import { TeamPeriodsModal } from "./TeamPeriodsModal";
import { Badge, ErrorBox, Loading, fmtBps } from "./ui";

/**
 * Hoa hồng team theo kỳ: mỗi dòng một team (kỳ đang chạy, kỳ cần chốt, tiền chờ chi). Đặt kỳ, chốt, đã chi làm trong
 * cửa sổ "Các kỳ" của từng team (cùng cửa sổ với nút ở trang Cộng tác viên).
 */
export default function TeamCommissionPage() {
  const { adm } = useAdmin();
  const affiliates = useAffiliateMap();
  const periods = useAsync(async (signal) => (await adm<TeamPeriod[]>("/team-periods", { signal })).data, []);
  const [open, setOpen] = useState<AdminAffiliate | null>(null);

  const teams = affiliates.data ? [...affiliates.data.values()].filter((a) => a.isTeam && a.status !== "PENDING" && a.status !== "REJECTED") : [];
  const byTeam = overviewByTeam(teams.map((t) => t.id), periods.data ?? []);
  const dueCount = [...byTeam.values()].reduce((n, o) => n + o.due.length, 0);
  const unpaid = [...byTeam.values()].reduce((t, o) => ({ count: t.count + o.unpaid.count, amount: t.amount + o.unpaid.amount }), { count: 0, amount: 0 });
  const loading = (affiliates.loading && !affiliates.data) || (periods.loading && !periods.data);
  const ready = !!affiliates.data && !!periods.data;

  return (
    <>
      <div className="ad-head"><h1>Hoa hồng team</h1><button className="ad-btn" type="button" onClick={() => { affiliates.reload(); periods.reload(); }}>Làm mới</button></div>
      <ErrorBox error={affiliates.error ?? periods.error} onRetry={() => { affiliates.reload(); periods.reload(); }} />
      <Loading loading={loading} />
      {ready && (dueCount > 0 || unpaid.count > 0) && (
        <p className="ad-info" role="status">
          {dueCount > 0 && <>Có <b>{dueCount}</b> kỳ đã hết cần chốt. </>}
          {unpaid.count > 0 && <><b>{unpaid.count}</b> kỳ đã chốt chờ chi, tổng <b>{formatVnd(unpaid.amount)}</b>.</>}
        </p>
      )}
      {ready && teams.length === 0 && (
        <p className="ad-muted">Chưa có team nào. Đổi vai trò tài khoản sang <b>Team Kinh Doanh</b> ở trang <Link className="ad-link" to="/admin/accounts">Tài khoản</Link>.</p>
      )}
      {ready && teams.length > 0 && (
        <div className="ad-table-wrap">
          <table className="ad-table">
            <thead><tr><th>Team</th><th>Kỳ đang chạy</th><th>Cần chốt</th><th className="num">Chờ chi</th><th></th></tr></thead>
            <tbody>
              {teams.map((t) => {
                const o = byTeam.get(t.id)!;
                return (
                  <tr key={t.id}>
                    <td><AffiliateName a={t} fallback={t.fullName} bold /><div className="ad-muted">Mã {t.referralCode}{t.status === "SUSPENDED" ? " · Tạm ngưng" : ""}</div></td>
                    <td>{o.running ? <>{o.running.label} · {fmtBps(o.running.rateBps)}</> : <span className="ad-muted">{o.hasCurrentOrUpcoming ? "Chưa tới kỳ" : "Chưa đặt kỳ"}</span>}</td>
                    <td>{o.due.length > 0 ? <Badge tone="amber">{o.due.map((p) => p.label).join(", ")}</Badge> : <span className="ad-muted">—</span>}</td>
                    <td className="num">{o.unpaid.count > 0 ? <b>{formatVnd(o.unpaid.amount)}</b> : <span className="ad-muted">—</span>}</td>
                    <td className="actions"><div className="ad-row-actions"><IconButton icon="calendar" label={`Các kỳ của ${t.fullName}`} tone={o.due.length > 0 || o.unpaid.count > 0 ? "primary" : undefined} onClick={() => setOpen(t)} /></div></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {open && <TeamPeriodsModal team={open} onClose={() => { setOpen(null); periods.reload(); }} />}
    </>
  );
}
