import { useState } from "react";
import { useAdmin } from "../admin/AdminContext";
import { DonutChart, HBarChart } from "../admin/ReportCharts";
import { ErrorBox, Field, Loading, Pager, fmtDate, useList } from "../admin/ui";
import { periodLabel } from "../lib/partner";
import { barHeights, provinceRows, type CustomerInterval, type PartnerCustomer, type PartnerCustomerSummary } from "../lib/partnerCustomers";
import { useAsync } from "../lib/useAsync";

const INTERVALS: Array<[CustomerInterval, string]> = [["day", "30 ngày"], ["month", "12 tháng"]];
const SORTS: Array<[string, string]> = [["-lastOrderAt", "Đặt gần nhất"], ["-orders", "Nhiều đơn nhất"], ["-firstOrderAt", "Khách mới nhất"]];
const PAGE_SIZE = 20;

function Stat({ label, value, sub }: { label: string; value: number; sub: string }) {
  return (
    <div className="ad-card ad-stat">
      <div className="ad-muted">{label}</div>
      <div className="ad-stat-value">{value}</div>
      <small className="ad-muted">{sub}</small>
    </div>
  );
}

/** Biểu đồ cột: số khách mới (đơn hợp lệ đầu tiên qua link của CTV) theo ngày hoặc tháng. */
function NewCustomersChart({ timeline, interval }: { timeline: PartnerCustomerSummary["timeline"]; interval: CustomerInterval }) {
  const heights = barHeights(timeline.map((t) => t.newCustomers));
  const total = timeline.reduce((n, t) => n + t.newCustomers, 0);
  const step = interval === "day" ? 5 : 1; // 30 ngày thì ghi nhãn thưa
  if (total === 0) return <p className="ad-muted">Chưa có khách mới trong {interval === "day" ? "30 ngày" : "12 tháng"} gần nhất.</p>;
  return (
    <>
      <div className="ad-chart is-dense" role="img" aria-label={`Khách mới theo ${interval === "day" ? "ngày" : "tháng"}: tổng ${total} khách`}>
        {timeline.map((t, i) => (
          <div className="ad-bar" key={t.period} title={`${periodLabel(t.period)}: ${t.newCustomers} khách mới`}>
            <div className="ad-bar-fill" style={{ height: `${heights[i]}%` }} />
            <span style={i % step === 0 || i === timeline.length - 1 ? undefined : { visibility: "hidden" }}>{periodLabel(t.period)}</span>
          </div>
        ))}
      </div>
      <p className="ad-muted">Tổng {total} khách mới trong {interval === "day" ? "30 ngày" : "12 tháng"} gần nhất. Rê chuột lên cột để xem số từng {interval === "day" ? "ngày" : "tháng"}.</p>
    </>
  );
}

/** Khách hàng của CTV: những người đã đặt đơn qua link của bạn. Chỉ tên viết tắt và tỉnh/thành để bảo vệ thông tin khách. */
export default function CustomersPage() {
  const { adm } = useAdmin();
  const [interval, setTimelineInterval] = useState<CustomerInterval>("day");
  const [sort, setSort] = useState("-lastOrderAt");
  const [page, setPage] = useState(1);
  const summary = useAsync(async (signal) => (await adm<PartnerCustomerSummary>(`/me/customers/summary?interval=${interval}`, { signal })).data, [interval]);
  const list = useList<PartnerCustomer>("/me/customers", { page, pageSize: PAGE_SIZE, sort });
  const s = summary.data;

  return (
    <>
      <div className="ad-head"><h1>Khách hàng của bạn</h1></div>
      <p className="ad-muted" style={{ marginTop: 0 }}>
        Khách đã có đơn hợp lệ qua link của bạn (không gồm đơn hủy, hoàn trả và đơn bạn tự mua). Để bảo vệ thông tin khách, chỉ hiện tên viết tắt và tỉnh/thành.
        Đây là số khách và số đơn, không phải hoa hồng; hoa hồng xem ở mục Hoa hồng.
      </p>

      <ErrorBox error={summary.error} onRetry={summary.reload} />
      <Loading loading={summary.loading && !s} />
      {s && (
        <>
          <div className="ad-cols ad-stat-grid">
            <Stat label="Tổng số khách" value={s.totals.customers} sub="Đã có ít nhất 1 đơn hợp lệ" />
            <Stat label="Khách quay lại" value={s.totals.returning} sub="Đặt từ 2 đơn trở lên" />
            <Stat label="Khách mua 1 lần" value={s.totals.oneTime} sub="Mới có 1 đơn hợp lệ" />
          </div>

          <section className="ad-card ad-chart-card" style={{ marginTop: 14 }}>
            <div className="ad-head" style={{ marginBottom: 6 }}>
              <h2 style={{ margin: 0 }}>Khách mới</h2>
              <div className="ad-row-actions" role="group" aria-label="Chọn khoảng thời gian">
                {INTERVALS.map(([k, label]) => <button key={k} type="button" className={`ad-btn small${interval === k ? " primary" : ""}`} aria-pressed={interval === k} onClick={() => setTimelineInterval(k)}>{label}</button>)}
              </div>
            </div>
            <NewCustomersChart timeline={s.timeline} interval={s.interval} />
          </section>

          <div className="ad-cols" style={{ marginTop: 14 }}>
            <section className="ad-card ad-chart-card">
              <h2>Khách mới và quay lại</h2>
              <DonutChart label="Khách mua 1 lần và khách quay lại" center={String(s.totals.customers)} centerSub="khách" format={String} empty="Chưa có khách nào đặt hàng qua link của bạn."
                items={[
                  { key: "one", name: "Mua 1 lần", value: s.totals.oneTime },
                  { key: "returning", name: "Quay lại (từ 2 đơn)", value: s.totals.returning },
                ]} />
            </section>
            <section className="ad-card ad-chart-card">
              <h2>Theo tỉnh/thành</h2>
              <HBarChart label="Số khách theo tỉnh/thành" format={(v) => `${v} khách`} empty="Chưa có khách nào."
                items={provinceRows(s.byProvince).map((p) => ({ key: p.province, name: p.province, value: p.customers }))} />
              <p className="ad-muted">Theo địa chỉ giao hàng của đơn gần nhất.</p>
            </section>
          </div>

          <section className="ad-card ad-chart-card" style={{ marginTop: 14 }}>
            <h2>Khách đặt nhiều đơn nhất</h2>
            <HBarChart label="Số đơn của từng khách" format={(v) => `${v} đơn`} empty="Chưa có khách nào."
              items={s.topCustomers.map((c, i) => ({ key: `${i}`, name: c.name, value: c.orders, sub: c.province }))} />
            <p className="ad-muted">Tối đa 10 khách.</p>
          </section>
        </>
      )}

      <div className="ad-head" style={{ marginTop: 20 }}>
        <h2 style={{ margin: 0 }}>Danh sách khách</h2>
        <Field label="Sắp xếp">
          <select value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }}>
            {SORTS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </Field>
      </div>
      <ErrorBox error={list.error} onRetry={list.reload} />
      <Loading loading={list.loading && !list.data} empty={!list.loading && !list.error && list.data?.items.length === 0} />
      {list.data && list.data.items.length > 0 && (
        <div className="ad-table-wrap">
          <table className="ad-table">
            <thead><tr><th>Khách</th><th>Tỉnh / thành</th><th className="num">Số đơn</th><th>Đơn đầu tiên</th><th>Đơn gần nhất</th></tr></thead>
            <tbody>
              {list.data.items.map((c, i) => (
                <tr key={`${page}-${i}`}><td><b>{c.name}</b></td><td>{c.province}</td><td className="num">{c.orders}</td><td>{fmtDate(c.firstOrderAt)}</td><td>{fmtDate(c.lastOrderAt)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager meta={list.data?.meta} onPage={setPage} />
    </>
  );
}
