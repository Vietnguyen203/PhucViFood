import { useState } from "react";
import { Link } from "react-router";
import { formatVnd } from "../lib/money";
import { CARE_CHANNEL_LABEL } from "../lib/admin/types";
import { useAdmin } from "./AdminContext";
import { CareNoteModal } from "./OrderDetailPage";
import { Badge, ConfirmModal, ErrorBox, Field, FilterBar, Loading, Pager, fmtDateTime, useList, useListFilters } from "./ui";

interface QueueItem {
  id: string; code: string; shipName: string; shipPhone: string; totalAmount: number; deliveredAt: string | null; daysWaiting: number; careNoteCount: number;
  lastCareNote: { note: string; contactChannel: string | null; contactedAt: string } | null;
}

/** Đơn đã giao nhưng chưa hoàn tất: cần CSKH liên hệ xác nhận khách đã nhận, đơn giao lâu nhất lên đầu. */
export default function CskhPage() {
  const { adm, notify } = useAdmin();
  const fl = useListFilters({ contacted: "", minDays: "" });
  const list = useList<QueueItem>("/orders/cskh-queue", { page: fl.page, pageSize: fl.pageSize, extra: fl.applied });
  const [noting, setNoting] = useState<QueueItem | null>(null);
  const [completing, setCompleting] = useState<QueueItem | null>(null);
  return (
    <>
      <div className="ad-head"><h1>Hàng chờ CSKH</h1></div>
      <FilterBar onApply={fl.apply} onReset={fl.reset}>
        <Field label="Liên hệ">
          <select value={fl.filters.contacted} onChange={(e) => fl.applyNow({ contacted: e.target.value })}>
            <option value="">Tất cả</option><option value="no">Chưa liên hệ</option><option value="yes">Đã liên hệ</option>
          </select>
        </Field>
        <Field label="Đã chờ">
          <select value={fl.filters.minDays} onChange={(e) => fl.applyNow({ minDays: e.target.value })}>
            <option value="">Tất cả</option><option value="3">Từ 3 ngày</option><option value="7">Từ 7 ngày</option>
          </select>
        </Field>
      </FilterBar>
      <ErrorBox error={list.error} onRetry={list.reload} />
      <Loading loading={list.loading && !list.data} empty={!list.loading && !list.error && list.data?.items.length === 0} />
      {list.data && list.data.items.length > 0 && (
        <div className="ad-table-wrap">
          <table className="ad-table">
            <thead><tr><th>Mã đơn</th><th>Khách nhận</th><th>Giao lúc</th><th>Đã chờ</th><th className="num">Tổng tiền</th><th>Lần liên hệ gần nhất</th><th className="actions">Thao tác</th></tr></thead>
            <tbody>
              {list.data.items.map((o) => (
                <tr key={o.id}>
                  <td><Link className="ad-link" to={`/admin/orders/${o.id}`}><b>{o.code}</b></Link></td>
                  <td>{o.shipName}<div><a className="ad-link" href={`tel:${o.shipPhone}`} aria-label={`Gọi ${o.shipName} số ${o.shipPhone}`}>{o.shipPhone}</a></div></td>
                  <td>{fmtDateTime(o.deliveredAt)}</td>
                  <td><Badge tone={o.daysWaiting >= 7 ? "red" : o.daysWaiting >= 3 ? "amber" : "gray"}>{o.daysWaiting} ngày</Badge></td>
                  <td className="num">{formatVnd(o.totalAmount)}</td>
                  <td>
                    {o.lastCareNote ? (
                      <>{o.lastCareNote.contactChannel && <Badge>{CARE_CHANNEL_LABEL[o.lastCareNote.contactChannel] ?? o.lastCareNote.contactChannel}</Badge>} {o.lastCareNote.note}
                        <div className="ad-muted">{fmtDateTime(o.lastCareNote.contactedAt)} · {o.careNoteCount} lần</div></>
                    ) : <span className="ad-muted">Chưa liên hệ</span>}
                  </td>
                  <td className="actions">
                    <div className="ad-row-actions">
                      <button type="button" className="ad-btn small" onClick={() => setNoting(o)}>Ghi liên hệ</button>
                      <button type="button" className="ad-btn small primary" onClick={() => setCompleting(o)}>Hoàn tất</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager meta={list.data?.meta} onPage={fl.setPage} />
      {noting && <CareNoteModal orderId={noting.id} title={`Ghi liên hệ: đơn ${noting.code}`} onClose={() => setNoting(null)} onSaved={list.reload} />}
      {completing && (
        <ConfirmModal title="Hoàn tất đơn" confirmLabel="Hoàn tất đơn" onClose={() => setCompleting(null)}
          message={<>Xác nhận khách <b>{completing.shipName}</b> đã nhận đơn <b>{completing.code}</b> ({formatVnd(completing.totalAmount)}). Đơn chuyển sang Hoàn tất và rời khỏi hàng chờ; hoa hồng liên quan được xác nhận theo quy định.</>}
          onConfirm={async () => { await adm(`/orders/${completing.id}/complete`, { method: "POST" }); notify(`Đã hoàn tất đơn ${completing.code}`); list.reload(); }} />
      )}
    </>
  );
}
