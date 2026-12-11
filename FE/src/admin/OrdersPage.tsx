import { Fragment, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { describeError } from "../lib/api";
import { formatVnd } from "../lib/money";
import { dayEnd, dayStart } from "../lib/admin/query";
import { ORDER_STATUS_LABEL, PAYMENT_METHOD_LABEL, PAYMENT_STATUS_LABEL, type AdminOrder, type OrderStatus, type PaymentStatus } from "../lib/admin/types";
import { dayCountText, groupByDay, isSortedByPlacedAt, vnDayLabel, vnTime } from "../lib/admin/orderDays";
import { checkState, pruneSelection, runEach, toggleGroup, toggleOne, type BulkResult } from "../lib/admin/selection";
import { buildXlsx, exportFileName, saveBlob } from "../lib/admin/xlsx";
import { ExportButton } from "./ExportButton";
import { orderColumns } from "../lib/admin/exportColumns";
import { useAdmin } from "./AdminContext";
import { AffiliateName } from "./AffiliateDetailModal";
import { Badge, ConfirmModal, ErrorBox, Field, FilterBar, Loading, Modal, Pager, SelectBox, SortHeader, fmtDateTime, useAction, useList, useListFilters } from "./ui";
import { DateField } from "./DateField";
import { useAffiliateMap } from "./useAffiliateMap";
import { sourceChannelLabel } from "../lib/admin/sources";

export const statusTone = (s: OrderStatus) => (s === "COMPLETED" || s === "DELIVERED" ? "green" : s === "CANCELLED" || s === "RETURNED" ? "red" : s === "PLACED" ? "amber" : "blue") as "green" | "red" | "amber" | "blue";
export const paymentTone = (s: PaymentStatus) => (s === "PAID" ? "green" : s === "REFUNDED" ? "gray" : s === "UNPAID" ? "amber" : "blue") as "green" | "gray" | "amber" | "blue";

/** Số cột của bảng (ô tick + 8 cột), để dòng tiêu đề ngày trải hết chiều ngang. */
const COLUMN_COUNT = 9;
const EMPTY_SET: ReadonlySet<string> = new Set();

export default function OrdersPage() {
  const fl = useListFilters({ q: "", status: "", paymentStatus: "", paymentMethod: "", from: "", to: "" });
  const a = fl.applied;
  const query = {
    sort: fl.sort ?? "-placedAt", q: a.q,
    filters: { status: a.status, paymentStatus: a.paymentStatus, paymentMethod: a.paymentMethod, placedAt: { gte: dayStart(a.from), lte: dayEnd(a.to) } },
  };
  const list = useList<AdminOrder>("/orders", { ...query, page: fl.page, pageSize: fl.pageSize });
  const { adm, notify, readOnly } = useAdmin();
  // Tên team/CTV của đơn (CSKH không có quyền xem danh sách CTV nên chỉ thấy mã giới thiệu).
  const affiliates = useAffiliateMap(!readOnly);
  const navigate = useNavigate();
  const act = useAction();
  const [confirming, setConfirming] = useState<string | null>(null);
  // Nút "Xác nhận" ngay trên dòng đơn Mới đặt: xác nhận đơn rồi mở phiếu đơn hàng để làm bước tiếp (giao vận chuyển, in, chăm sóc).
  const confirmOrder = async (o: AdminOrder) => {
    setConfirming(o.id);
    const ok = await act.run(async () => { await adm<AdminOrder>(`/orders/${o.id}/confirm`, { method: "POST" }); }, `Đã xác nhận đơn ${o.code}`);
    setConfirming(null);
    if (ok) navigate(`/admin/orders/${o.id}`);
    else list.reload();
  };

  // Chọn đơn: chỉ trong trang đang xem; đổi bộ lọc, sắp xếp hay trang thì bỏ chọn.
  const items = useMemo(() => list.data?.items ?? [], [list.data]);
  const ids = useMemo(() => items.map((o) => o.id), [items]);
  const [rawSelected, setSelected] = useState<ReadonlySet<string>>(EMPTY_SET);
  const viewKey = JSON.stringify([query, fl.page]);
  useEffect(() => { setSelected(EMPTY_SET); }, [viewKey]);
  const selected = useMemo(() => pruneSelection(rawSelected, ids), [rawSelected, ids]);
  const chosen = items.filter((o) => selected.has(o.id));
  const chosenPlaced = chosen.filter((o) => o.status === "PLACED");
  const pageState = checkState(ids, selected);

  const meta = list.data?.meta;
  const groups = isSortedByPlacedAt(fl.sort) ? groupByDay(items, (o) => o.placedAt, meta?.page ?? 1, meta?.totalPages ?? 1) : null;

  const [askBulkConfirm, setAskBulkConfirm] = useState(false);
  const [results, setResults] = useState<BulkResult<AdminOrder>[] | null>(null);
  const bulkConfirm = async () => {
    const r = await runEach(chosenPlaced, (o) => adm<AdminOrder>(`/orders/${o.id}/confirm`, { method: "POST" }), (e) => describeError(e));
    const okCount = r.filter((x) => x.ok).length;
    notify(`Đã xác nhận ${okCount}/${r.length} đơn`, okCount === r.length ? "ok" : "error");
    setResults(r);
    setSelected(EMPTY_SET);
    list.reload();
  };
  const [exporting, setExporting] = useState(false);
  const exportChosen = async () => {
    setExporting(true);
    try {
      saveBlob(await buildXlsx("Đơn hàng", orderColumns, chosen), exportFileName("don-hang-da-chon"));
      notify(`Đã xuất ${chosen.length} đơn đã chọn`);
    } catch (e) {
      notify(describeError(e, "Không xuất được file, vui lòng thử lại."), "error");
    } finally { setExporting(false); }
  };

  const row = (o: AdminOrder) => (
    <tr key={o.id} className={selected.has(o.id) ? "is-selected" : undefined}>
      {!readOnly && (
        <td className="select">
          <label className="ad-select-cell">
            <SelectBox state={selected.has(o.id) ? "all" : "none"} label={`Chọn đơn ${o.code}`} onToggle={() => setSelected((s) => toggleOne(s, o.id))} />
            <span className="ad-select-hint" aria-hidden="true">Chọn</span>
          </label>
        </td>
      )}
      <td><Link className="ad-link" to={`/admin/orders/${o.id}`}><b>{o.code}</b></Link></td>
      <td className="ad-time">{groups ? vnTime(o.placedAt) : fmtDateTime(o.placedAt)}</td>
      <td>{o.shipping.name}<div className="ad-muted">{o.shipping.phone}</div></td>
      <td className="num">{formatVnd(o.totalAmount)}</td>
      <td><Badge tone={statusTone(o.status)}>{ORDER_STATUS_LABEL[o.status]}</Badge></td>
      <td>{PAYMENT_METHOD_LABEL[o.paymentMethod]}<div><Badge tone={paymentTone(o.paymentStatus)}>{PAYMENT_STATUS_LABEL[o.paymentStatus]}</Badge></div></td>
      <td>
        {o.attribution.affiliateId
          ? <><AffiliateName a={affiliates.data?.get(o.attribution.affiliateId)} fallback={o.attribution.referralCodeUsed ?? "Có"} /><div className="ad-muted">{o.attribution.source === "CODE" ? "Nhập mã" : sourceChannelLabel({ affiliateId: o.attribution.affiliateId, channelCode: o.attribution.channelCode })}</div></>
          : "—"}
        {o.attribution.isSelfPurchase && <div><Badge tone="amber">Tự mua</Badge></div>}
      </td>
      <td className="actions">
        {!readOnly && o.status === "PLACED" && (
          <button type="button" className="ad-btn small primary" disabled={act.busy} aria-label={`Xác nhận đơn ${o.code}`} onClick={() => void confirmOrder(o)}>
            {confirming === o.id ? "Đang xác nhận..." : "Xác nhận"}
          </button>
        )}
      </td>
    </tr>
  );

  return (
    <>
      <div className="ad-head"><h1>Đơn hàng</h1>{!readOnly && <ExportButton path="/orders" query={query} sheet="Đơn hàng" filePrefix="don-hang" columns={orderColumns} />}</div>
      <FilterBar onApply={fl.apply} onReset={fl.reset}>
        <Field label="Tìm kiếm"><input value={fl.filters.q} onChange={(e) => fl.setField("q", e.target.value)} placeholder="Mã đơn, tên, SĐT..." /></Field>
        <Field label="Trạng thái">
          <select value={fl.filters.status} onChange={(e) => fl.applyNow({ status: e.target.value })}>
            <option value="">Tất cả</option>
            {Object.entries(ORDER_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="Thanh toán">
          <select value={fl.filters.paymentStatus} onChange={(e) => fl.applyNow({ paymentStatus: e.target.value })}>
            <option value="">Tất cả</option>
            {Object.entries(PAYMENT_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="Hình thức">
          <select value={fl.filters.paymentMethod} onChange={(e) => fl.applyNow({ paymentMethod: e.target.value })}>
            <option value="">Tất cả</option>
            {Object.entries(PAYMENT_METHOD_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="Từ ngày"><DateField value={fl.filters.from} onChange={(v) => fl.setField("from", v)} /></Field>
        <Field label="Đến ngày"><DateField value={fl.filters.to} onChange={(v) => fl.setField("to", v)} /></Field>
      </FilterBar>
      <ErrorBox error={list.error} onRetry={list.reload} />
      <Loading loading={list.loading && !list.data} empty={!list.loading && !list.error && list.data?.items.length === 0} />
      {items.length > 0 && (
        <>
          {/* Điện thoại: bảng thành thẻ, không có hàng tiêu đề cột nên đặt ô "chọn tất cả" ở đây. */}
          {!readOnly && (
            <label className="ad-select-all-m">
              <SelectBox state={pageState} label="Chọn tất cả đơn trên trang này" onToggle={() => setSelected((s) => toggleGroup(s, ids))} />
              <span aria-hidden="true">Chọn tất cả trên trang ({ids.length} đơn)</span>
            </label>
          )}
          <div className="ad-table-wrap">
            <table className="ad-table ad-orders">
              <thead>
                <tr>
                  {!readOnly && <th className="select"><SelectBox state={pageState} label="Chọn tất cả đơn trên trang này" onToggle={() => setSelected((s) => toggleGroup(s, ids))} /></th>}
                  <th>Mã đơn</th><SortHeader label={groups ? "Giờ đặt" : "Đặt lúc"} field="placedAt" sort={fl.sort} onSort={fl.toggleSort} /><th>Khách nhận</th>
                  <SortHeader label="Tổng tiền" field="totalAmount" sort={fl.sort} onSort={fl.toggleSort} /><th>Trạng thái</th><th>Thanh toán</th><th>CTV</th><th><span className="sr-only">Thao tác</span></th>
                </tr>
              </thead>
              <tbody>
                {groups
                  ? groups.map((g) => {
                    const dayIds = g.items.map((o) => o.id);
                    const label = vnDayLabel(g.key);
                    return (
                      <Fragment key={g.key}>
                        <tr className="ad-day-row">
                          <th colSpan={readOnly ? COLUMN_COUNT - 1 : COLUMN_COUNT} scope="colgroup">
                            <label className="ad-day-head">
                              {!readOnly && <SelectBox state={checkState(dayIds, selected)} label={`Chọn các đơn ngày ${label} trên trang này`} onToggle={() => setSelected((s) => toggleGroup(s, dayIds))} />}
                              <span>{label}</span>
                              <span className="ad-day-count">· {dayCountText(g)}</span>
                            </label>
                          </th>
                        </tr>
                        {g.items.map(row)}
                      </Fragment>
                    );
                  })
                  : items.map(row)}
              </tbody>
            </table>
          </div>
        </>
      )}
      <Pager meta={meta} onPage={fl.setPage} />

      {!readOnly && chosen.length > 0 && (
        <div className="ad-bulk-bar" role="region" aria-label="Thao tác với đơn đã chọn">
          <span className="ad-bulk-count" role="status">Đã chọn <b>{chosen.length}</b> đơn</span>
          <div className="ad-bulk-actions">
            <button type="button" className="ad-btn primary" disabled={chosenPlaced.length === 0 || act.busy} onClick={() => setAskBulkConfirm(true)}
              title={chosenPlaced.length === 0 ? "Không có đơn Mới đặt trong các đơn đã chọn" : undefined}>
              Xác nhận {chosenPlaced.length} đơn Mới đặt
            </button>
            <button type="button" className="ad-btn" disabled={exporting} onClick={() => void exportChosen()}>{exporting ? "Đang xuất..." : "Xuất Excel đã chọn"}</button>
            <button type="button" className="ad-btn" onClick={() => setSelected(EMPTY_SET)}>Bỏ chọn</button>
          </div>
        </div>
      )}

      {askBulkConfirm && (
        <ConfirmModal title="Xác nhận các đơn đã chọn" confirmLabel={`Xác nhận ${chosenPlaced.length} đơn`} onClose={() => setAskBulkConfirm(false)} onConfirm={bulkConfirm}
          message={(
            <>
              <p>Xác nhận lần lượt <b>{chosenPlaced.length}</b> đơn Mới đặt: {chosenPlaced.map((o) => o.code).join(", ")}.</p>
              {chosen.length > chosenPlaced.length && <p className="ad-muted">{chosen.length - chosenPlaced.length} đơn đã chọn không ở trạng thái Mới đặt nên bỏ qua.</p>}
            </>
          )} />
      )}

      {results && (
        <Modal title="Kết quả xác nhận đơn" onClose={() => setResults(null)}>
          <p role="status">Thành công {results.filter((r) => r.ok).length}/{results.length} đơn.</p>
          <ul className="ad-bulk-results">
            {results.map((r) => (
              <li key={r.item.id}>
                <Link className="ad-link" to={`/admin/orders/${r.item.id}`}><b>{r.item.code}</b></Link>
                {r.ok ? <Badge tone="green">Đã xác nhận</Badge> : <><Badge tone="red">Lỗi</Badge><span className="ad-bulk-error">{r.error}</span></>}
              </li>
            ))}
          </ul>
          <div className="ad-form-actions"><button type="button" className="ad-btn primary" onClick={() => setResults(null)}>Đóng</button></div>
        </Modal>
      )}
    </>
  );
}
