import { useState } from "react";
import { formatVnd } from "../lib/money";
import { PAYOUT_REQUEST_STATUS_LABEL, bankLine, payoutRequestTone, type PayoutRequest } from "../lib/payoutRequest";
import { useAdmin } from "./AdminContext";
import { AffiliateName } from "./AffiliateDetailModal";
import { useAffiliateNames } from "./AffiliatesPage";
import { ExportButton } from "./ExportButton";
import { payoutRequestColumns } from "../lib/admin/exportColumns";
import { Badge, ConfirmModal, ErrorBox, Field, FilterBar, FormModal, Loading, Pager, fmtDateTime, useList, useListFilters } from "./ui";

function ApproveModal({ request, onClose, onDone }: { request: PayoutRequest; onClose: () => void; onDone: () => void }) {
  const { adm, notify } = useAdmin();
  const [ref, setRef] = useState("");
  const [note, setNote] = useState("");
  return (
    <FormModal title="Duyệt và chi trả" submitLabel="Đã chuyển khoản, chi trả" onClose={onClose}
      onSubmit={async () => {
        await adm(`/payout-requests/${request.id}/approve`, { method: "POST", body: { paymentReference: ref.trim() || undefined, note: note.trim() || undefined } });
        notify("Đã chi trả");
        onDone();
      }}>
      {(err) => (
        <>
          <p className="ad-info">
            Chuyển khoản cho <b>{request.affiliate?.fullName ?? "cộng tác viên"}</b>: {bankLine(request.bank)}.<br />
            Số dư lúc gửi yêu cầu: <b>{formatVnd(request.amount)}</b>. Khi bấm xác nhận, hệ thống gom <b>toàn bộ hoa hồng đã xác nhận</b> của CTV vào một đợt chi trả (số thực chuyển đã trừ khoản trừ chờ, nếu có) và đóng yêu cầu này. Hãy chuyển khoản xong rồi mới bấm.
          </p>
          <Field label="Mã giao dịch chuyển khoản" error={err.paymentReference}><input value={ref} onChange={(e) => setRef(e.target.value)} maxLength={100} autoFocus /></Field>
          <Field label="Ghi chú" error={err.note}><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></Field>
        </>
      )}
    </FormModal>
  );
}

/** Admin xử lý yêu cầu rút hoa hồng của CTV: duyệt (chi trả) hoặc từ chối kèm lý do. Mức tối thiểu cài ở Cấu hình bán hàng. */
export default function PayoutRequestsPage() {
  const fl = useListFilters({ status: "PENDING" });
  const names = useAffiliateNames();
  const query = { sort: "-createdAt", filters: { status: fl.applied.status } };
  const list = useList<PayoutRequest>("/payout-requests", { ...query, page: fl.page, pageSize: fl.pageSize });
  const { adm } = useAdmin();
  const [approve, setApprove] = useState<PayoutRequest | null>(null);
  const [reject, setReject] = useState<PayoutRequest | null>(null);
  const items = list.data?.items ?? [];

  return (
    <>
      <div className="ad-head"><h1>Yêu cầu rút tiền</h1><ExportButton path="/payout-requests" query={query} sheet="Yêu cầu rút tiền" filePrefix="yeu-cau-rut-tien" columns={payoutRequestColumns} /></div>
      <p className="ad-muted">CTV gửi yêu cầu khi hoa hồng đã xác nhận đạt mức tối thiểu (cài ở Cấu hình bán hàng). Duyệt = tạo đợt chi trả cho CTV; từ chối phải ghi lý do để CTV biết.</p>
      <FilterBar onApply={fl.apply} onReset={fl.reset}>
        <Field label="Trạng thái">
          <select value={fl.filters.status} onChange={(e) => fl.applyNow({ status: e.target.value })}>
            <option value="">Tất cả</option>{Object.entries(PAYOUT_REQUEST_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
      </FilterBar>
      <ErrorBox error={list.error} onRetry={list.reload} />
      <Loading loading={list.loading && !list.data} empty={!list.loading && !list.error && items.length === 0} />
      {items.length > 0 && (
        <div className="ad-table-wrap">
          <table className="ad-table">
            <thead><tr><th>Cộng tác viên</th><th className="num">Số dư lúc gửi</th><th>Nhận tiền</th><th>Gửi lúc</th><th>Trạng thái</th><th></th></tr></thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.id}>
                  <td><AffiliateName a={names.map.get(r.affiliateId)} fallback={r.affiliate?.fullName ?? "—"} bold />{r.affiliate && <div className="ad-muted">{r.affiliate.referralCode} · {r.affiliate.phone}</div>}</td>
                  <td className="num"><b>{formatVnd(r.amount)}</b></td>
                  <td>{bankLine(r.bank)}{r.note && <div className="ad-muted">“{r.note}”</div>}</td>
                  <td>{fmtDateTime(r.createdAt)}</td>
                  <td>
                    <Badge tone={payoutRequestTone(r.status)}>{PAYOUT_REQUEST_STATUS_LABEL[r.status]}</Badge>
                    {r.handledAt && <div className="ad-muted">{fmtDateTime(r.handledAt)}</div>}
                    {r.rejectReason && <div className="ad-muted">Lý do: {r.rejectReason}</div>}
                  </td>
                  <td className="actions">
                    {r.status === "PENDING" && (
                      <div className="ad-row-actions">
                        <button className="ad-btn small primary" onClick={() => setApprove(r)}>Duyệt</button>
                        <button className="ad-btn small" onClick={() => setReject(r)}>Từ chối</button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager meta={list.data?.meta} onPage={fl.setPage} />
      {approve && <ApproveModal request={approve} onClose={() => setApprove(null)} onDone={() => { setApprove(null); list.reload(); }} />}
      {reject && (
        <ConfirmModal title={`Từ chối yêu cầu của ${reject.affiliate?.fullName ?? "CTV"}`} confirmLabel="Từ chối" danger reason={{ label: "Lý do", required: true }} onClose={() => setReject(null)}
          message="CTV sẽ thấy lý do này. Hoa hồng của họ giữ nguyên và họ có thể gửi lại yêu cầu."
          onConfirm={async (reason) => { await adm(`/payout-requests/${reject.id}/reject`, { method: "POST", body: { reason } }); list.reload(); }} />
      )}
    </>
  );
}
