import { useState } from "react";
import { CONSULTATION_STATUS_LABEL, formatPhone, type Consultation } from "../lib/consultation";
import { useAdmin } from "./AdminContext";
import { IconButton } from "./icons";
import { Badge, ErrorBox, Field, FilterBar, FormModal, Loading, Pager, SortHeader, fmtDateTime, useList, useListFilters } from "./ui";

const TONE: Record<string, "amber" | "green" | "gray"> = { NEW: "amber", CONTACTED: "green", SPAM: "gray" };

/** Cập nhật một yêu cầu: trạng thái và ghi chú sau khi gọi. */
function UpdateModal({ item, onClose, onSaved }: { item: Consultation; onClose: () => void; onSaved: () => void }) {
  const { adm, notify } = useAdmin();
  const [status, setStatus] = useState(item.status === "NEW" ? "CONTACTED" : item.status);
  const [note, setNote] = useState(item.adminNote ?? "");
  return (
    <FormModal title={`Cập nhật yêu cầu ${formatPhone(item.phone)}`} onClose={onClose}
      onSubmit={async () => {
        await adm(`/consultation-requests/${item.id}`, { method: "PATCH", body: { status, adminNote: note } });
        notify("Đã cập nhật yêu cầu tư vấn");
        onSaved();
      }}>
      {(errors) => (
        <>
          <Field label="Trạng thái" error={errors.status}>
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              {Object.entries(CONSULTATION_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="Ghi chú sau khi gọi" error={errors.adminNote} hint={`${note.length}/500 ký tự.`}>
            <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Vd: đã tư vấn set quà Tết, hẹn gọi lại thứ Hai" />
          </Field>
        </>
      )}
    </FormModal>
  );
}

/** Khách để lại SĐT ở trang chủ để được gọi tư vấn. Mặc định hiện yêu cầu đang chờ gọi, mới nhất lên đầu. */
export default function ConsultationsPage() {
  const fl = useListFilters({ q: "", status: "NEW" });
  const list = useList<Consultation>("/consultation-requests", { page: fl.page, pageSize: fl.pageSize, sort: fl.sort ?? "-createdAt", q: fl.applied.q, filters: { status: fl.applied.status } });
  const [edit, setEdit] = useState<Consultation | null>(null);
  return (
    <>
      <div className="ad-head"><h1>Yêu cầu tư vấn</h1></div>
      <p className="ad-muted">Khách để lại số điện thoại ở trang chủ. Gọi lại rồi cập nhật trạng thái để không gọi trùng.</p>
      <FilterBar onApply={fl.apply} onReset={fl.reset}>
        <Field label="Tìm số điện thoại"><input value={fl.filters.q} onChange={(e) => fl.setField("q", e.target.value)} placeholder="0912..." inputMode="tel" /></Field>
        <Field label="Trạng thái">
          <select value={fl.filters.status} onChange={(e) => fl.applyNow({ status: e.target.value })}>
            <option value="">Tất cả</option>{Object.entries(CONSULTATION_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
      </FilterBar>
      <ErrorBox error={list.error} onRetry={list.reload} />
      <Loading loading={list.loading && !list.data} empty={!list.loading && !list.error && list.data?.items.length === 0} />
      {list.data && list.data.items.length > 0 && (
        <div className="ad-table-wrap">
          <table className="ad-table">
            <thead><tr><th>Số điện thoại</th><th>Khách ghi</th><SortHeader label="Gửi lúc" field="createdAt" sort={fl.sort} onSort={fl.toggleSort} /><th>Trạng thái</th><th>Ghi chú của admin</th><th></th></tr></thead>
            <tbody>
              {list.data.items.map((c) => (
                <tr key={c.id}>
                  <td><a className="ad-link" href={`tel:${c.phone}`}><b>{formatPhone(c.phone)}</b></a>{c.sourcePath && <div className="ad-muted">Từ trang {c.sourcePath}</div>}</td>
                  <td>{c.note || <span className="ad-muted">Không ghi</span>}</td>
                  <td>{fmtDateTime(c.createdAt)}</td>
                  <td><Badge tone={TONE[c.status] ?? "gray"}>{CONSULTATION_STATUS_LABEL[c.status] ?? c.status}</Badge></td>
                  <td>{c.adminNote || <span className="ad-muted">-</span>}{c.handledAt && <div className="ad-muted">{fmtDateTime(c.handledAt)}</div>}</td>
                  <td className="actions"><div className="ad-row-actions"><IconButton icon="edit" label="Cập nhật" onClick={() => setEdit(c)} /></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager meta={list.data?.meta} onPage={fl.setPage} />
      {edit && <UpdateModal item={edit} onClose={() => setEdit(null)} onSaved={list.reload} />}
    </>
  );
}
