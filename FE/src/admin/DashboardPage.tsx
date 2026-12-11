import { Link } from "react-router";
import { useStockTracking } from "../lib/stockTracking";
import { formatVnd } from "../lib/money";
import { useAsync } from "../lib/useAsync";
import type { OrderOverview } from "../lib/admin/dashboard";
import type { TeamPeriod } from "../lib/teamPeriods";
import { ORDER_STATUS_LABEL, type AdminProduct, type OrderStatus } from "../lib/admin/types";
import { useAdmin } from "./AdminContext";
import { Badge, ErrorBox, Loading } from "./ui";

const LOW_STOCK = 10;
const PIPELINE: OrderStatus[] = ["PLACED", "CONFIRMED", "SHIPPING", "DELIVERED"];

/** Tổng số bản ghi từ meta phân trang của một danh sách (pageSize=1 để nhẹ). */
function useCount(path: string) {
  const { adm } = useAdmin();
  return useAsync(async (signal) => (await adm<unknown[]>(path, { signal })).meta?.pagination?.total ?? 0, [path]);
}

function Stat({ label, value, sub, to, tone, loading }: { label: string; value: string | number; sub?: string; to?: string; tone?: "red" | "amber"; loading?: boolean }) {
  const body = (
    <div className={`ad-card ad-stat${tone ? ` ${tone}` : ""}`}>
      <div className="ad-muted">{label}</div>
      <div className="ad-stat-value">{loading ? "…" : value}</div>
      {sub && <small className="ad-muted">{sub}</small>}
    </div>
  );
  return to ? <Link to={to} className="ad-stat-link">{body}</Link> : body;
}

export default function DashboardPage() {
  const { adm } = useAdmin();
  const overview = useAsync(async (signal) => (await adm<OrderOverview>("/orders/stats", { signal })).data, []);
  const pendingAffiliates = useCount("/affiliates?filter[status]=PENDING&pageSize=1");
  const payable = useCount("/commissions?filter[status]=CONFIRMED&pageSize=1");
  const adjustments = useCount("/adjustments?filter[status]=PENDING&pageSize=1");
  const payoutRequests = useCount("/payout-requests?filter[status]=PENDING&pageSize=1");
  const consultations = useCount("/consultation-requests?filter[status]=NEW&pageSize=1");
  const teamDue = useAsync(async (signal) => (await adm<TeamPeriod[]>("/team-periods?status=OPEN", { signal })).data.filter((p) => p.canFinalize).length, []);
  const tracking = useStockTracking();
  const lowStock = useAsync(async (signal) => {
    const r = await adm<AdminProduct[]>(`/products?filter[stockQuantity][lte]=${LOW_STOCK}&filter[isVisible]=true&sort=stockQuantity&pageSize=6`, { signal });
    return { items: r.data, total: r.meta?.pagination?.total ?? r.data.length };
  }, []);

  const o = overview.data;
  const counts = [pendingAffiliates, payable, adjustments, payoutRequests, consultations, teamDue];
  const reloadAll = () => { overview.reload(); lowStock.reload(); counts.forEach((c) => c.reload()); };
  /** Ô "cần xử lý": có việc thì tô vàng, không có thì để trơn. */
  const todo = (label: string, n: number | undefined, to: string, sub?: string, loading?: boolean) => (
    <Stat label={label} value={n ?? 0} sub={sub} to={to} loading={loading} tone={(n ?? 0) > 0 ? "amber" : undefined} />
  );

  return (
    <>
      <div className="ad-head"><h1>Tổng quan</h1><button className="ad-btn" onClick={reloadAll}>Làm mới</button></div>

      {/* Việc cần làm trước, số liệu sau; biểu đồ và phân tích ở trang Báo cáo. */}
      <h2>Cần xử lý</h2>
      <ErrorBox error={overview.error} onRetry={overview.reload} />
      <div className="ad-cols ad-stat-grid">
        {todo("Đơn mới đặt", o?.byStatus.PLACED, "/admin/orders", "Chờ xác nhận", !o)}
        {todo("Đơn chờ chuyển khoản", o?.awaitingPayment, "/admin/orders", "Đang giữ hàng", !o)}
        {todo("Đơn chờ CSKH", o?.cskhWaiting, "/admin/care-queue", "Đã giao, chưa hoàn tất", !o)}
        {todo("Yêu cầu tư vấn mới", consultations.data, "/admin/consultations", undefined, consultations.loading)}
        {todo("CTV chờ duyệt", pendingAffiliates.data, "/admin/affiliates", undefined, pendingAffiliates.loading)}
        {todo("Yêu cầu rút tiền", payoutRequests.data, "/admin/payout-requests", "Chờ duyệt", payoutRequests.loading)}
        {todo("Kỳ team cần chốt", teamDue.data, "/admin/team-commission", "Đã hết kỳ", teamDue.loading)}
        <Stat label="Hoa hồng chờ chi trả" value={payable.data ?? 0} loading={payable.loading} sub="Đã xác nhận" to="/admin/payouts" />
        <Stat label="Khoản trừ chờ" value={adjustments.data ?? 0} loading={adjustments.loading} to="/admin/adjustments" />
      </div>
      <ErrorBox error={counts.find((c) => c.error)?.error} />

      {o && (
        <>
          <h2>Đơn hàng đang xử lý</h2>
          <div className="ad-cols ad-stat-grid">
            {PIPELINE.map((st) => <Stat key={st} label={ORDER_STATUS_LABEL[st]} value={o.byStatus[st] ?? 0} to="/admin/orders" />)}
          </div>

          <div className="ad-head" style={{ marginTop: 20 }}>
            <h2 style={{ margin: 0 }}>Doanh thu</h2>
            <Link className="ad-link" to="/admin/reports">Xem báo cáo →</Link>
          </div>
          <div className="ad-cols ad-stat-grid">
            <Stat label="Hôm nay" value={formatVnd(o.today.revenue)} sub={`${o.today.orders} đơn`} />
            <Stat label="7 ngày gần nhất" value={formatVnd(o.last7Days.revenue)} sub={`${o.last7Days.orders} đơn`} />
            <Stat label="30 ngày gần nhất" value={formatVnd(o.last30Days.revenue)} sub={`${o.last30Days.orders} đơn`} />
          </div>
          <small className="ad-muted">Đơn hợp lệ (không gồm hủy, hoàn trả), theo ngày đặt, giờ Việt Nam.</small>
        </>
      )}
      <Loading loading={overview.loading && !o} />

      {/* Đang tắt quản lý tồn kho thì không có "hàng sắp hết" để theo dõi. */}
      {tracking !== false && (<>
      <div className="ad-head" style={{ marginTop: 20 }}>
        <h2 style={{ margin: 0 }}>Hàng sắp hết (còn từ {LOW_STOCK} trở xuống)</h2>
        <Link className="ad-link" to="/admin/products">Quản lý tồn kho →</Link>
      </div>
      <ErrorBox error={lowStock.error} onRetry={lowStock.reload} />
      <Loading loading={lowStock.loading && !lowStock.data} />
      {lowStock.data && (lowStock.data.items.length === 0 ? <p className="ad-muted">Không có sản phẩm nào sắp hết hàng.</p> : (
        <div className="ad-table-wrap">
          <table className="ad-table">
            <thead><tr><th>Sản phẩm</th><th>Danh mục</th><th className="num">Tồn kho</th></tr></thead>
            <tbody>
              {lowStock.data.items.map((p) => (
                <tr key={p.id}><td><b>{p.name}</b><div className="ad-muted">{p.sku ?? "—"}</div></td><td>{p.category?.name ?? "—"}</td><td className="num"><Badge tone={p.stockQuantity === 0 ? "red" : "amber"}>{p.stockQuantity === 0 ? "Hết hàng" : p.stockQuantity}</Badge></td></tr>
              ))}
            </tbody>
          </table>
          {lowStock.data.total > lowStock.data.items.length && <p className="ad-muted" style={{ padding: "0 12px" }}>và {lowStock.data.total - lowStock.data.items.length} sản phẩm khác.</p>}
        </div>
      ))}
      </>)}
    </>
  );
}
