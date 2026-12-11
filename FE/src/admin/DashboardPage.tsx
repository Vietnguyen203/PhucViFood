import { Link } from "react-router";
import { useStockTracking } from "../lib/stockTracking";
import { formatVnd } from "../lib/money";
import { useAsync } from "../lib/useAsync";
import { splitTodos, type OrderOverview } from "../lib/admin/dashboard";
import type { TeamPeriod } from "../lib/teamPeriods";
import { ORDER_STATUS_LABEL, type AdminProduct, type OrderStatus } from "../lib/admin/types";
import { useAdmin } from "./AdminContext";
import { AdIcon } from "./icons";
import { Badge, ErrorBox, Loading } from "./ui";

const LOW_STOCK = 10;
const PIPELINE: OrderStatus[] = ["PLACED", "CONFIRMED", "SHIPPING", "DELIVERED"];

/** Tổng số bản ghi từ meta phân trang của một danh sách (pageSize=1 để nhẹ). */
function useCount(path: string) {
  const { adm } = useAdmin();
  return useAsync(async (signal) => (await adm<unknown[]>(path, { signal })).meta?.pagination?.total ?? 0, [path]);
}

interface Todo { key: string; label: string; sub?: string; to: string; count: number | undefined; loading: boolean }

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
  const fromCount = (c: { data?: number; loading: boolean }) => ({ count: c.data, loading: c.loading });
  // Thứ tự ưu tiên: đơn và khách trước, rồi việc của cộng tác viên.
  const todos: Todo[] = [
    { key: "placed", label: "Đơn mới đặt", sub: "Chờ xác nhận", to: "/admin/orders", count: o?.byStatus.PLACED, loading: !o && overview.loading },
    { key: "payment", label: "Đơn chờ chuyển khoản", sub: "Đang giữ hàng", to: "/admin/orders", count: o?.awaitingPayment, loading: !o && overview.loading },
    { key: "cskh", label: "Đơn chờ CSKH", sub: "Đã giao, chưa hoàn tất", to: "/admin/care-queue", count: o?.cskhWaiting, loading: !o && overview.loading },
    { key: "consult", label: "Yêu cầu tư vấn mới", to: "/admin/consultations", ...fromCount(consultations) },
    { key: "affiliates", label: "CTV chờ duyệt", to: "/admin/affiliates", ...fromCount(pendingAffiliates) },
    { key: "payoutRequests", label: "Yêu cầu rút tiền", sub: "Chờ duyệt", to: "/admin/payout-requests", ...fromCount(payoutRequests) },
    { key: "teamDue", label: "Kỳ team cần chốt", sub: "Đã hết kỳ", to: "/admin/team-commission", ...fromCount(teamDue) },
    { key: "payable", label: "Hoa hồng chờ chi trả", sub: "Đã xác nhận", to: "/admin/payouts", ...fromCount(payable) },
    { key: "adjustments", label: "Khoản trừ chờ", to: "/admin/adjustments", ...fromCount(adjustments) },
  ];
  const t = splitTodos(todos);
  const revenue: Array<[string, { orders: number; revenue: number }]> = o ? [["Hôm nay", o.today], ["7 ngày gần nhất", o.last7Days], ["30 ngày gần nhất", o.last30Days]] : [];

  return (
    <>
      <div className="ad-head"><h1>Tổng quan</h1><button className="ad-btn" onClick={reloadAll}>Làm mới</button></div>
      <ErrorBox error={overview.error} onRetry={overview.reload} />
      <ErrorBox error={counts.find((c) => c.error)?.error} />

      {/* Việc cần làm trước, số liệu sau; biểu đồ và phân tích ở trang Báo cáo. Chỉ liệt kê mục đang có việc. */}
      <div className="ad-dash">
        <section className="ad-card ad-dash-todo" aria-labelledby="dash-todo">
          <div className="ad-dash-head">
            <h2 id="dash-todo">Cần xử lý</h2>
            {!t.loading && <span className="ad-muted">{t.active.length > 0 ? `${t.active.length} mục đang chờ` : "Đã xong hết"}</span>}
          </div>
          {t.active.length > 0 && (
            <ul className="ad-todo-list">
              {t.active.map((i) => (
                <li key={i.key}>
                  <Link to={i.to} className="ad-todo-row">
                    <span className="ad-todo-text"><b>{i.label}</b>{i.sub && <small className="ad-muted">{i.sub}</small>}</span>
                    <span className="ad-todo-count">{i.count}</span>
                    <span className="ad-todo-go" aria-hidden="true">›</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {t.loading && t.active.length === 0 && <p className="ad-muted" role="status">Đang tải…</p>}
          {!t.loading && t.active.length === 0 && <p className="ad-todo-empty"><AdIcon name="check" size={18} /> Không có việc nào đang chờ.</p>}
          {t.idle.length > 0 && (
            <div className="ad-todo-idle">
              <span className="ad-muted">Không có việc chờ:</span>
              {t.idle.map((i) => <Link key={i.key} to={i.to} className="ad-todo-chip">{i.label}</Link>)}
            </div>
          )}
        </section>

        <div className="ad-dash-side">
          <section className="ad-card" aria-labelledby="dash-flow">
            <h2 id="dash-flow" className="ad-dash-title">Đơn hàng đang xử lý</h2>
            {o ? (
              <ol className="ad-flow">
                {PIPELINE.map((st) => {
                  const n = o.byStatus[st] ?? 0;
                  return (
                    <li key={st}>
                      <Link to="/admin/orders" className={`ad-flow-step${n === 0 ? " is-zero" : ""}`}>
                        <span className="ad-muted">{ORDER_STATUS_LABEL[st]}</span><b>{n}</b>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            ) : <Loading loading={overview.loading} />}
          </section>

          <section className="ad-card" aria-labelledby="dash-revenue">
            <div className="ad-dash-head">
              <h2 id="dash-revenue">Doanh thu</h2>
              <Link className="ad-link" to="/admin/reports">Xem báo cáo →</Link>
            </div>
            {o ? (
              <>
                <dl className="ad-revenue">
                  {revenue.map(([label, w]) => (
                    <div key={label} className={w.orders === 0 ? "is-zero" : undefined}>
                      <dt>{label}</dt>
                      <dd><b>{formatVnd(w.revenue)}</b><small className="ad-muted">{w.orders} đơn</small></dd>
                    </div>
                  ))}
                </dl>
                <small className="ad-muted">Đơn hợp lệ (không gồm hủy, hoàn trả), theo ngày đặt, giờ Việt Nam.</small>
              </>
            ) : <Loading loading={overview.loading} />}
          </section>
        </div>
      </div>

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
