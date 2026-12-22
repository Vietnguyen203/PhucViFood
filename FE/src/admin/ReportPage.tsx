import { useMemo } from "react";
import { compactVnd, formatVnd } from "../lib/money";
import { useAsync } from "../lib/useAsync";
import { chartBars, monthlyPoints } from "../lib/admin/dashboard";
import { affiliatesCsv, dailyCsv, productsCsv, viewedProducts, viewedProductsCsv, type CommissionReport, type ProductViewsReport, type SalesReport } from "../lib/admin/report";
import type { ProductSummary } from "../lib/partner";
import { COMMISSION_STATUS_LABEL, ORDER_STATUS_LABEL, PAYMENT_METHOD_LABEL, type CommissionStatus, type OrderStatus } from "../lib/admin/types";
import { useAdmin } from "./AdminContext";
import { ColumnChart } from "./ColumnChart";
import { DonutChart, HBarChart } from "./ReportCharts";
import { ErrorBox, Loading } from "./ui";
import { PeriodPicker, usePeriod } from "./PeriodPicker";

const COMMISSION_ORDER: CommissionStatus[] = ["ESTIMATED", "CONFIRMED", "PAID", "CANCELLED"];
const STATUS_ORDER: OrderStatus[] = ["PLACED", "CONFIRMED", "SHIPPING", "DELIVERED", "COMPLETED", "CANCELLED", "RETURNED"];

/** Tải một chuỗi CSV về máy. */
function saveCsv(name: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Stat({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="ad-card ad-stat">
      <div className="ad-muted">{label}</div>
      <div className="ad-stat-value">{value}</div>
      {sub && <small className="ad-muted">{sub}</small>}
    </div>
  );
}

/** Báo cáo bán hàng theo kỳ (ngày / tuần / tháng / năm, giờ Việt Nam): đơn và doanh thu trước, rồi hoa hồng và chi trả; kèm xuất CSV. */
export default function ReportPage() {
  const { adm } = useAdmin();
  const periodState = usePeriod("month");
  const applied = periodState.period;

  const report = useAsync(async (signal) => (await adm<SalesReport>(`/orders/report?from=${applied.from}&to=${applied.to}`, { signal })).data, [applied.from, applied.to]);
  const commission = useAsync(async (signal) => (await adm<CommissionReport>(`/commissions/report?from=${applied.from}&to=${applied.to}`, { signal })).data, [applied.from, applied.to]);
  const views = useAsync(async (signal) => {
    const data = (await adm<ProductViewsReport>(`/traffic-sources/products?from=${applied.from}&to=${applied.to}`, { signal })).data;
    // tracking chỉ lưu mã sản phẩm: tra tên ở catalog (tối đa 10 mã, gồm cả sản phẩm đã ẩn).
    const ids = data.products.map((p) => p.productId);
    const summaries = ids.length ? (await adm<ProductSummary[]>(`/product-summaries?ids=${ids.join(",")}`, { signal })).data : [];
    return { data, names: new Map(summaries.map((s) => [s.id, s.name])) };
  }, [applied.from, applied.to]);
  const r = report.data;
  const cr = commission.data;
  const viewed = useMemo(() => (views.data ? viewedProducts(views.data.data, views.data.names) : null), [views.data]);
  // Kỳ năm: mỗi cột một tháng (mm/yyyy) cho dễ đọc; các kỳ khác mỗi cột một ngày.
  const byMonth = periodState.kind === "year";
  const bars = r ? (byMonth ? chartBars(monthlyPoints(r.daily)).map((b) => ({ ...b, label: `${b.date.slice(5, 7)}/${b.date.slice(0, 4)}` })) : chartBars(r.daily)) : [];
  const placedTotal = r ? STATUS_ORDER.reduce((n, st) => n + (r.byStatus[st] ?? 0), 0) : 0;
  const shareOfAffiliate = r && r.totals.revenue > 0 ? Math.round((r.totals.viaAffiliate.revenue / r.totals.revenue) * 100) : 0;

  return (
    <>
      <div className="ad-head"><h1>Báo cáo</h1></div>
      <PeriodPicker state={periodState} />

      <h2>Đơn và doanh thu</h2>

      <ErrorBox error={report.error} onRetry={report.reload} />
      <Loading loading={report.loading && !r} />
      {r && (
        <>
          <div className="ad-cols ad-stat-grid">
            <Stat label="Doanh thu" value={formatVnd(r.totals.revenue)} sub={`${r.range.days} ngày`} />
            <Stat label="Số đơn" value={r.totals.orders} />
            <Stat label="Giá trị đơn trung bình" value={formatVnd(r.totals.averageOrderValue)} />
            <Stat label="Đơn qua cộng tác viên" value={r.totals.viaAffiliate.orders} sub={`${formatVnd(r.totals.viaAffiliate.revenue)} (${shareOfAffiliate}% doanh thu)`} />
          </div>

          <div className="ad-card" style={{ marginTop: 14 }}>
            <div className="ad-head" style={{ marginBottom: 6 }}>
              <h2 style={{ margin: 0 }}>Doanh thu theo {byMonth ? "tháng" : "ngày"}</h2>
              <button className="ad-btn small" onClick={() => saveCsv(`bao-cao-${r.range.from}_${r.range.to}.csv`, dailyCsv(r))}>Xuất CSV</button>
            </div>
            <ColumnChart label={`Biểu đồ doanh thu theo ${byMonth ? "tháng" : "ngày"}`} labelSpace={byMonth ? 60 : undefined}
              columns={bars.map((b) => ({ key: b.date, label: b.label, heightPct: b.heightPct, title: `${b.label}: ${formatVnd(b.revenue)} · ${b.orders} đơn` }))} />
          </div>

          <div className="ad-cols" style={{ marginTop: 14 }}>
            <section className="ad-card ad-chart-card">
              <h2>Nguồn doanh thu</h2>
              <DonutChart label="Doanh thu theo nguồn" center={compactVnd(r.totals.revenue)} centerSub="doanh thu" format={formatVnd} empty="Chưa có đơn hợp lệ trong kỳ này."
                items={[
                  { key: "direct", name: "Không qua CTV", value: r.totals.revenue - r.totals.viaAffiliate.revenue, sub: `${r.totals.orders - r.totals.viaAffiliate.orders} đơn` },
                  { key: "affiliate", name: "Qua cộng tác viên", value: r.totals.viaAffiliate.revenue, sub: `${r.totals.viaAffiliate.orders} đơn` },
                ]} />
            </section>
            <section className="ad-card ad-chart-card">
              <h2>Theo hình thức thanh toán</h2>
              <DonutChart label="Doanh thu theo hình thức thanh toán" center={compactVnd(r.totals.revenue)} centerSub="doanh thu" format={formatVnd} empty="Chưa có đơn hợp lệ trong kỳ này."
                items={r.byPayment.map((m) => ({ key: m.method, name: PAYMENT_METHOD_LABEL[m.method] ?? m.method, value: m.revenue, sub: `${m.orders} đơn` }))} />
            </section>
          </div>

          <div className="ad-cols" style={{ marginTop: 14 }}>
            <section className="ad-card ad-chart-card">
              <h2>Đơn theo trạng thái</h2>
              <DonutChart label="Số đơn theo trạng thái" center={String(placedTotal)} centerSub="đơn đã đặt" format={String} empty="Chưa có đơn nào đặt trong kỳ này."
                items={STATUS_ORDER.map((st) => ({ key: st, name: ORDER_STATUS_LABEL[st], value: r.byStatus[st] ?? 0 }))} />
            </section>
            <section className="ad-card ad-chart-card">
              <div className="ad-head" style={{ marginBottom: 8 }}>
                <h2 style={{ margin: 0 }}>Sản phẩm bán chạy</h2>
                {r.topProducts.length > 0 && <button className="ad-btn small" onClick={() => saveCsv(`san-pham-${r.range.from}_${r.range.to}.csv`, productsCsv(r))}>Xuất CSV</button>}
              </div>
              <HBarChart label="Doanh thu theo sản phẩm" format={formatVnd} empty="Chưa có đơn hợp lệ trong kỳ này."
                items={r.topProducts.map((p) => ({ key: p.productId, name: p.name, value: p.revenue, sub: `${p.quantity} sản phẩm` }))} />
            </section>
          </div>
        </>
      )}

      <h2>Lượt xem sản phẩm</h2>
      <ErrorBox error={views.error} onRetry={views.reload} />
      <Loading loading={views.loading && !viewed} />
      {viewed && views.data && (
        <section className="ad-card ad-chart-card">
          <div className="ad-head" style={{ marginBottom: 8 }}>
            <h2 style={{ margin: 0 }}>Sản phẩm được xem nhiều nhất</h2>
            {viewed.length > 0 && <button className="ad-btn small" onClick={() => saveCsv(`luot-xem-${views.data!.data.range.from}_${views.data!.data.range.to}.csv`, viewedProductsCsv(viewed))}>Xuất CSV</button>}
          </div>
          <HBarChart label="Lượt xem theo sản phẩm" format={(v) => `${v} lượt xem`} empty="Chưa có lượt xem sản phẩm trong kỳ này."
            items={viewed.map((p) => ({ key: p.productId, name: p.name, value: p.views, sub: `${p.viewers} người xem · ${p.addToCart} thêm giỏ` }))} />
        </section>
      )}

      <h2>Hoa hồng và chi trả</h2>
      <ErrorBox error={commission.error} onRetry={commission.reload} />
      <Loading loading={commission.loading && !cr} />
      {cr && (
        <>
          <div className="ad-cols ad-stat-grid">
            <Stat label="Hoa hồng phát sinh" value={formatVnd(cr.commissions.amount)} sub={`${cr.commissions.count} khoản (không gồm đã hủy)`} />
            <Stat label="Đã chi trả" value={formatVnd(cr.payouts.paidAmount)} sub={`${cr.payouts.count} đợt${cr.payouts.adjustmentAmount > 0 ? `, đã trừ ${formatVnd(cr.payouts.adjustmentAmount)}` : ""}`} />
            <Stat label="CTV mới đăng ký" value={cr.affiliates.registered} sub={`${cr.affiliates.approved} CTV được duyệt`} />
          </div>
          <div className="ad-cols" style={{ marginTop: 14 }}>
            <section className="ad-card ad-chart-card">
              <h2>Hoa hồng theo trạng thái</h2>
              <DonutChart label="Hoa hồng phát sinh theo trạng thái" center={compactVnd(cr.commissions.amount)} centerSub="hoa hồng" format={formatVnd} empty="Chưa có hoa hồng trong kỳ này."
                items={COMMISSION_ORDER.filter((k) => k !== "CANCELLED").map((k) => ({ key: k, name: COMMISSION_STATUS_LABEL[k] ?? k, value: cr.commissions.byStatus[k]?.amount ?? 0, sub: `${cr.commissions.byStatus[k]?.count ?? 0} khoản` }))} />
              {(cr.commissions.byStatus.CANCELLED?.count ?? 0) > 0 && (
                <p className="ad-muted">Không tính {cr.commissions.byStatus.CANCELLED.count} khoản đã hủy ({formatVnd(cr.commissions.byStatus.CANCELLED.amount)}).</p>
              )}
            </section>
            <section className="ad-card ad-chart-card">
              <div className="ad-head" style={{ marginBottom: 8 }}>
                <h2 style={{ margin: 0 }}>CTV có hoa hồng cao nhất</h2>
                {cr.topAffiliates.length > 0 && <button className="ad-btn small" onClick={() => saveCsv(`ctv-${cr.range.from}_${cr.range.to}.csv`, affiliatesCsv(cr))}>Xuất CSV</button>}
              </div>
              <HBarChart label="Hoa hồng theo cộng tác viên" format={formatVnd} empty="Chưa có hoa hồng trong kỳ này."
                items={cr.topAffiliates.map((a) => ({ key: a.affiliateId, name: a.fullName ?? a.affiliateId.slice(0, 8), value: a.amount, sub: [a.referralCode, `${a.commissions} khoản`].filter(Boolean).join(" · ") }))} />
            </section>
          </div>
        </>
      )}
    </>
  );
}
