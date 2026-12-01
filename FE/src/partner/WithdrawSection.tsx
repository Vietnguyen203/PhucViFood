import { useState } from "react";
import { Link } from "react-router";
import { useAdmin } from "../admin/AdminContext";
import { Badge, ConfirmModal, ErrorBox, Field, FormModal, Loading, Pager, fmtDateTime, useList } from "../admin/ui";
import { useAsync } from "../lib/useAsync";
import { formatVnd } from "../lib/money";
import { PAYOUT_REQUEST_STATUS_LABEL, bankLine, payoutRequestTone, progressPercent, shortfall, type PayoutBalance, type PayoutRequest } from "../lib/payoutRequest";

function RequestModal({ balance, onClose, onDone }: { balance: PayoutBalance; onClose: () => void; onDone: () => void }) {
  const { adm, notify } = useAdmin();
  const [note, setNote] = useState("");
  return (
    <FormModal title="Yêu cầu rút hoa hồng" submitLabel="Gửi yêu cầu" onClose={onClose}
      onSubmit={async () => {
        await adm("/me/payout-requests", { method: "POST", body: { note: note.trim() || undefined } });
        notify("Đã gửi yêu cầu rút tiền");
        onDone();
      }}>
      {(err) => (
        <>
          <p className="ad-info">Bạn sẽ rút toàn bộ số dư hiện có: <b>{formatVnd(balance.availableAmount)}</b>. Phúc Vị sẽ chuyển khoản theo thông tin nhận tiền trong hồ sơ của bạn; số tiền thực nhận do hệ thống tính lúc chi.</p>
          <Field label="Lời nhắn (không bắt buộc)" error={err.note}><textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></Field>
        </>
      )}
    </FormModal>
  );
}

/** Khối "Rút tiền" ở trang Chi trả của CTV: số dư rút được, mức tối thiểu, nút gửi yêu cầu và lịch sử yêu cầu. */
export function WithdrawSection() {
  const { adm } = useAdmin();
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const [cancel, setCancel] = useState<PayoutRequest | null>(null);
  const balance = useAsync((signal) => adm<PayoutBalance>("/me/payout-requests/balance", { signal }).then((r) => r.data), []);
  const requests = useList<PayoutRequest>("/me/payout-requests", { page, pageSize: 10, sort: "-createdAt" });
  const b = balance.data;
  const reload = () => { balance.reload(); requests.reload(); };

  return (
    <>
      <h2>Rút tiền</h2>
      <ErrorBox error={balance.error} onRetry={balance.reload} />
      <Loading loading={balance.loading && !b} />
      {b && (
        <div className="ad-card ad-withdraw">
          <div className="ad-withdraw-main">
            <div>
              <div className="ad-muted">Số dư có thể rút</div>
              <div className="ad-withdraw-amount">{formatVnd(b.availableAmount)}</div>
              {b.pendingAdjustmentAmount > 0 && <div className="ad-muted">Đã trừ {formatVnd(b.pendingAdjustmentAmount)} khoản trừ chờ (đơn hoàn)</div>}
            </div>
            <button className="ad-btn primary" disabled={!b.canRequest} onClick={() => setOpen(true)}>Yêu cầu rút tiền</button>
          </div>
          <div className="ad-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPercent(b.availableAmount, b.minPayoutAmount)} aria-label="Tiến độ tới mức rút tối thiểu">
            <span style={{ width: `${progressPercent(b.availableAmount, b.minPayoutAmount)}%` }} />
          </div>
          <p className="ad-muted">
            Mức rút tối thiểu: <b>{formatVnd(b.minPayoutAmount)}</b>.
            {shortfall(b.availableAmount, b.minPayoutAmount) > 0 && <> Bạn cần thêm <b>{formatVnd(shortfall(b.availableAmount, b.minPayoutAmount))}</b> hoa hồng đã xác nhận.</>}
          </p>
          {!b.canRequest && b.blockedReason !== "BELOW_MINIMUM" && b.blockedReason !== "OPEN_REQUEST" && b.blockedMessage && (
            <p className="ad-warn">
              {b.blockedMessage}
              {b.blockedReason === "NO_PAYMENT_INFO" && <> <Link className="ad-link" to="/affiliate/account/profile">Cập nhật hồ sơ</Link></>}
            </p>
          )}
          {b.openRequest && (
            <p className="ad-info">
              Yêu cầu <b>{formatVnd(b.openRequest.amount)}</b> gửi lúc {fmtDateTime(b.openRequest.createdAt)} đang chờ xử lý. Chuyển tới: {bankLine(b.openRequest.bank)}.{" "}
              <button className="ad-link" onClick={() => setCancel(b.openRequest)}>Hủy yêu cầu</button>
            </p>
          )}
        </div>
      )}

      <h3>Lịch sử yêu cầu</h3>
      <ErrorBox error={requests.error} onRetry={requests.reload} />
      <Loading loading={requests.loading && !requests.data} empty={!requests.loading && !requests.error && requests.data?.items.length === 0} />
      {requests.data && requests.data.items.length > 0 && (
        <div className="ad-table-wrap">
          <table className="ad-table">
            <thead><tr><th>Gửi lúc</th><th className="num">Số dư lúc gửi</th><th>Trạng thái</th><th>Xử lý</th></tr></thead>
            <tbody>
              {requests.data.items.map((r) => (
                <tr key={r.id}>
                  <td>{fmtDateTime(r.createdAt)}{r.note && <div className="ad-muted">{r.note}</div>}</td>
                  <td className="num"><b>{formatVnd(r.amount)}</b></td>
                  <td><Badge tone={payoutRequestTone(r.status)}>{PAYOUT_REQUEST_STATUS_LABEL[r.status]}</Badge></td>
                  <td>{r.handledAt ? fmtDateTime(r.handledAt) : "—"}{r.rejectReason && <div className="ad-muted">Lý do: {r.rejectReason}</div>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager meta={requests.data?.meta} onPage={setPage} />

      {open && b && <RequestModal balance={b} onClose={() => setOpen(false)} onDone={() => { setOpen(false); reload(); }} />}
      {cancel && (
        <ConfirmModal title="Hủy yêu cầu rút tiền" confirmLabel="Hủy yêu cầu" danger onClose={() => setCancel(null)}
          message="Yêu cầu sẽ bị hủy, số dư của bạn giữ nguyên và bạn có thể gửi lại bất cứ lúc nào."
          onConfirm={async () => { await adm(`/me/payout-requests/${cancel.id}/cancel`, { method: "POST" }); reload(); }} />
      )}
    </>
  );
}
