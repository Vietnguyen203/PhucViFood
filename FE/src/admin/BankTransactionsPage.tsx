import { useState } from "react";
import { Link } from "react-router";
import { formatVnd } from "../lib/money";
import { Badge, ErrorBox, Loading, Pager, fmtDateTime, useList } from "./ui";

interface BankTransaction {
  id: string; sepayId: number; gateway: string; accountNumber: string; transferType: "in" | "out"; amount: number; content: string;
  referenceCode: string | null; transactionAt: string; orderCode: string | null; orderId: string | null; result: string; note: string | null;
}

const RESULT: Record<string, { label: string; tone: "green" | "amber" | "red" | "gray" }> = {
  MATCHED: { label: "Đã tự xác nhận", tone: "green" },
  NO_ORDER: { label: "Không thấy đơn", tone: "red" },
  AMOUNT_MISMATCH: { label: "Chuyển thiếu", tone: "amber" },
  NOT_PAYABLE: { label: "Đơn không chờ CK", tone: "amber" },
  IGNORED: { label: "Bỏ qua", tone: "gray" },
};

const FILTERS: Array<[string, string]> = [["NO_ORDER,AMOUNT_MISMATCH,NOT_PAYABLE", "Cần xử lý"], ["", "Tất cả"], ["MATCHED", "Đã tự xác nhận"]];

/**
 * Giao dịch ngân hàng SePay báo về. Giao dịch khớp đơn được tự ghi nhận đã thanh toán; giao dịch "cần xử lý" (không có mã đơn,
 * chuyển thiếu, đơn đã hủy/đã trả) admin đối chiếu và xử lý tay trong trang đơn (ghi nhận thanh toán, liên hệ khách, hoàn tiền).
 */
export default function BankTransactionsPage() {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(FILTERS[0][0]);
  const list = useList<BankTransaction>("/bank-transactions", { page, pageSize: 20, ...(result ? { result } : {}) });
  return (
    <>
      <div className="ad-head"><h1>Giao dịch ngân hàng</h1></div>
      <p className="ad-muted">Tiền vào tài khoản do SePay báo về. Giao dịch có mã đơn và đủ tiền được tự xác nhận thanh toán; các giao dịch còn lại cần kiểm tra và xử lý trong trang đơn.</p>
      <div className="ad-filters" role="group" aria-label="Lọc giao dịch">
        {FILTERS.map(([v, label]) => (
          <button key={label} className={`ad-btn small${result === v ? " primary" : ""}`} onClick={() => { setResult(v); setPage(1); }}>{label}</button>
        ))}
      </div>
      <ErrorBox error={list.error} onRetry={list.reload} />
      <Loading loading={list.loading && !list.data} empty={!list.loading && !list.error && list.data?.items.length === 0} />
      {list.data && list.data.items.length > 0 && (
        <div className="ad-table-wrap">
          <table className="ad-table">
            <thead><tr><th>Thời gian</th><th className="num">Số tiền</th><th>Nội dung chuyển khoản</th><th>Đơn</th><th>Kết quả</th></tr></thead>
            <tbody>
              {list.data.items.map((t) => {
                const r = RESULT[t.result] ?? { label: t.result, tone: "gray" as const };
                return (
                  <tr key={t.id}>
                    <td>{fmtDateTime(t.transactionAt)}<div className="ad-muted">{t.gateway}{t.referenceCode ? ` · ${t.referenceCode}` : ""}</div></td>
                    <td className="num">{t.transferType === "out" ? "-" : ""}{formatVnd(t.amount)}</td>
                    <td style={{ maxWidth: 320, wordBreak: "break-word" }}>{t.content || <span className="ad-muted">(trống)</span>}</td>
                    <td>{t.orderId ? <Link className="ad-link" to={`/admin/orders/${t.orderId}`}><b>{t.orderCode}</b></Link> : t.orderCode ?? <span className="ad-muted">—</span>}</td>
                    <td><Badge tone={r.tone}>{r.label}</Badge>{t.note && <div className="ad-muted">{t.note}</div>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pager meta={list.data?.meta} onPage={setPage} />
    </>
  );
}
