import { useMemo } from "react";
import { Link } from "react-router";
import { useAsync } from "../lib/useAsync";
import { isoToVnDate } from "../lib/dates";
import {
  ACTIVITY_METRIC_LABEL, PRODUCT_SUMMARY_BATCH, channelBreakdown, channelName, chunk, fillTimeline, periodLabel, rangeToQuery,
  type ActivityMetric, type PartnerStats, type ProductSummary,
} from "../lib/partner";
import { useAdmin } from "../admin/AdminContext";
import { ErrorBox, Loading } from "../admin/ui";
import { ActivityLineChart, ChannelDonut, ProductBars, type ProductBar } from "./StatsCharts";

const CARDS: ActivityMetric[] = ["clicks", "visitors", "productViews", "addToCart", "checkoutStarts"];

/**
 * Hoạt động qua link giới thiệu của CTV: diễn biến theo ngày/tháng (đường), tỷ lệ theo kênh mạng xã hội (tròn) và
 * sản phẩm được quan tâm (cột). Đây là lượt tương tác, không phải hoa hồng hay đơn hàng.
 */
export function ActivitySection({ from, to }: { /** Khoảng ngày chọn ở đầu trang (YYYY-MM-DD, tính cả hai đầu). */ from: string; to: string }) {
  const { adm } = useAdmin();
  const range = { kind: "custom" as const, from, to };
  const rangeKey = JSON.stringify(range);

  const stats = useAsync(async (signal) => {
    const q = rangeToQuery(range);
    if ("error" in q) throw new Error(q.error);
    return (await adm<PartnerStats>(`/me/stats?from=${encodeURIComponent(q.from)}&to=${encodeURIComponent(q.to)}`, { signal })).data;
  }, [rangeKey]);

  // API cũ (chưa cập nhật) chưa có timeline/topProducts: coi như rỗng để trang không lỗi.
  const raw = stats.data;
  const legacy = !!raw && !raw.timeline;
  const d = useMemo(() => (raw ? { ...raw, interval: raw.interval ?? "day", timeline: raw.timeline ?? [], topProducts: raw.topProducts ?? [] } : undefined), [raw]);
  // Tên sản phẩm: tracking chỉ lưu mã nên hỏi catalog theo danh sách mã (gồm cả sản phẩm đã ẩn/xóa), chia lô theo giới hạn API.
  const productIds = (d?.topProducts ?? []).map((t) => t.productId);
  const idsKey = productIds.join(",");
  const catalog = useAsync(async (signal) => {
    const batches = chunk(productIds, PRODUCT_SUMMARY_BATCH);
    const pages = await Promise.all(batches.map(async (ids) => (await adm<ProductSummary[]>(`/product-summaries?ids=${ids.join(",")}`, { signal })).data));
    return pages.flat();
  }, [idsKey]);
  const timeline = useMemo(() => (d ? fillTimeline(d.timeline, d.range, d.interval) : []), [d]);
  const channels = useMemo(() => (d ? channelBreakdown(d) : []), [d]);
  const products: ProductBar[] = useMemo(() => {
    const byId = new Map((catalog.data ?? []).map((p) => [p.id, p]));
    return (d?.topProducts ?? []).map((t) => {
      const p = byId.get(t.productId);
      return { ...t, name: p?.name ?? null, slug: p?.slug ?? null, availability: p?.availability ?? null };
    });
  }, [d, catalog.data]);
  const totals = useMemo(() => {
    const t = { clicks: d?.clicks.total ?? 0, visitors: d?.clicks.uniqueVisitors ?? 0, productViews: 0, addToCart: 0, checkoutStarts: 0 };
    const key = { PRODUCT_VIEW: "productViews", ADD_TO_CART: "addToCart", CHECKOUT_START: "checkoutStarts" } as const;
    for (const e of d?.events ?? []) if (key[e.type]) t[key[e.type]] += e.count;
    return t;
  }, [d]);
  const peak = timeline.reduce<(typeof timeline)[number] | null>((best, p) => (p.clicks > (best?.clicks ?? 0) ? p : best), null);
  const unit = d?.interval === "month" ? "tháng" : "ngày";
  const empty = d && totals.clicks === 0 && totals.productViews + totals.addToCart + totals.checkoutStarts === 0;

  return (
    <section className="pt-activity" aria-labelledby="pt-activity-title">
      <div className="ad-head" style={{ marginTop: 20, marginBottom: 4 }}>
        <h2 id="pt-activity-title" style={{ margin: 0 }}>Hoạt động của link giới thiệu</h2>
        <span className="ad-muted">từ {isoToVnDate(from)} đến {isoToVnDate(to)}</span>
      </div>
      <p className="ad-muted pt-note">
        Đây là <b>hoạt động</b> của người xem (bấm, xem, thêm giỏ, bắt đầu thanh toán), chưa phải mua hàng. Đơn đã đặt xem ở{" "}
        <Link className="ad-link" to="/affiliate/account/orders">Đơn hàng</Link>, tiền xem ở <Link className="ad-link" to="/affiliate/account/commissions">Hoa hồng</Link>.
      </p>
      <details className="pt-explain">
        <summary>Vì sao số liệu có thể thấp hơn thực tế?</summary>
        <ul>
          <li>Chỉ ghi khi khách vào bằng link giới thiệu của bạn; hiệu lực tính từ lần bấm gần nhất theo số ngày của chương trình.</li>
          <li>Khách bấm link của CTV khác sau đó thì các hoạt động tiếp theo tính cho link mới.</li>
          <li>Khách đổi điện thoại hay trình duyệt, xóa dữ liệu duyệt web, dùng chế độ chặn theo dõi hoặc mạng lỗi thì lượt đó không được ghi.</li>
          <li>Khách tự nhập mã giới thiệu khi đặt hàng vẫn được tính đơn cho bạn, nhưng không có lượt bấm hay lượt xem.</li>
          <li>Người truy cập đếm theo trình duyệt, một người dùng hai máy được tính là hai.</li>
        </ul>
      </details>

      <ErrorBox error={stats.error} onRetry={stats.reload} />
      <Loading loading={stats.loading && !d} />
      {d && (
        <div className={stats.loading ? "pt-stale" : undefined} aria-busy={stats.loading}>
          <div className="ad-cols pt-cards">
            {CARDS.map((m) => <div className="ad-card" key={m}><div className="ad-muted">{ACTIVITY_METRIC_LABEL[m]}</div><h1 style={{ margin: "4px 0" }}>{totals[m].toLocaleString("vi-VN")}</h1></div>)}
          </div>

          {empty ? (
            <p className="ad-muted" style={{ marginTop: 12 }}>Chưa có lượt bấm hay tương tác trong khoảng này. Chia sẻ <Link className="ad-link" to="/affiliate/account/links">link giới thiệu</Link> để bắt đầu.</p>
          ) : (
            <>
              {/* Theo kênh đặt ngay dưới các ô số liệu cho dễ thấy; diễn biến theo ngày ở dưới. */}
              <div className="pt-split">
                <div className="ad-card pt-card">
                  <h3>Theo kênh mạng xã hội</h3>
                  <ChannelDonut rows={channels} />
                </div>

                <div className="ad-card pt-card">
                  <h3>Sản phẩm được quan tâm</h3>
                  {products.length === 0
                    ? <p className="ad-muted">Chưa có ai xem hay thêm giỏ sản phẩm qua link của bạn trong khoảng này.</p>
                    : (
                      <>
                        <ErrorBox error={catalog.error} onRetry={catalog.reload} />
                        <ProductBars items={products} namesLoading={catalog.loading} />
                        <small className="ad-muted">Tối đa 10 sản phẩm nhiều lượt xem và thêm giỏ nhất. Không có "Bắt đầu thanh toán" vì bước này không gắn với sản phẩm cụ thể.</small>
                      </>
                    )}
                </div>
              </div>

              {!legacy && <div className="ad-card pt-card">
                <h3>Diễn biến theo {unit}</h3>
                <ActivityLineChart points={timeline} interval={d.interval} />
                <p className="ad-muted pt-summary">
                  {totals.clicks.toLocaleString("vi-VN")} lượt bấm từ {totals.visitors.toLocaleString("vi-VN")} người truy cập
                  {peak ? `; nhiều nhất ${d.interval === "month" ? "tháng" : "ngày"} ${periodLabel(peak.period)} (${peak.clicks} lượt bấm)` : ""}.
                </p>
              </div>}

              <div className="ad-card pt-card">
                <h3>Chi tiết theo kênh</h3>
                <div className="ad-table-wrap">
                  <table className="ad-table">
                    <thead><tr><th>Kênh</th><th className="num">Lượt bấm</th><th className="num">Người truy cập</th><th className="num">Thêm vào giỏ</th><th className="num">Bắt đầu thanh toán</th></tr></thead>
                    <tbody>{channels.map((c) => <tr key={c.channelCode ?? "-"}><td>{channelName(c.channelCode)}</td><td className="num">{c.clicks}</td><td className="num">{c.visitors}</td><td className="num">{c.addToCart}</td><td className="num">{c.checkoutStarts}</td></tr>)}</tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
