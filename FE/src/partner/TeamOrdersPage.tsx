import { useState } from "react";
import { useSearchParams } from "react-router";
import { useAdmin } from "../admin/AdminContext";
import { Badge, ConfirmModal, ErrorBox, Field, FilterBar, Loading, Modal, Pager, fmtDateTime, useAction, useList, useListFilters } from "../admin/ui";
import { ORDER_STATUS_LABEL, PAYMENT_METHOD_LABEL, PAYMENT_STATUS_LABEL, type OrderStatus, type PaymentMethod, type PaymentStatus } from "../lib/admin/types";
import { toLocalPhone } from "../lib/checkout";
import { formatVnd } from "../lib/money";
import { ACTOR_LABEL, teamOrderActions, type TeamOrder } from "../lib/partner";
import { useAsync } from "../lib/useAsync";

type Action = ReturnType<typeof teamOrderActions>[number];

const statusTone = (s: string) => (s === "COMPLETED" || s === "DELIVERED" ? "green" : s === "CANCELLED" || s === "RETURNED" ? "red" : s === "PLACED" ? "amber" : "blue") as "green" | "red" | "amber" | "blue";
const paymentTone = (s: string) => (s === "PAID" ? "green" : s === "REFUNDED" ? "gray" : s === "UNPAID" ? "amber" : "blue") as "green" | "gray" | "amber" | "blue";

/** Chi tiết một đơn của team: người nhận, địa chỉ, sản phẩm, lịch sử và nút đổi trạng thái (xác nhận, giao, đã giao, hủy). */
function TeamOrderModal({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { adm } = useAdmin();
  const state = useAsync(async (signal) => (await adm<TeamOrder>(`/me/orders/${encodeURIComponent(id)}`, { signal })).data, [id]);
  const [local, setLocal] = useState<TeamOrder | null>(null);
  const [confirm, setConfirm] = useState<Action | null>(null);
  const act = useAction();
  const order = local && local.id === id ? local : state.data;
  const run = (t: Action, reason?: string) =>
    adm<TeamOrder>(`/me/orders/${order!.id}/${t.action}`, { method: "POST", ...(reason ? { body: { reason } } : {}) }).then((r) => { setLocal(r.data); onChanged(); });

  return (
    <Modal title={order ? `Đơn ${order.code}` : "Chi tiết đơn"} wide onClose={onClose}>
      {!order ? (
        <><ErrorBox error={state.error} onRetry={state.reload} /><Loading loading={state.loading} /></>
      ) : (
        <>
          <p>
            <Badge tone={statusTone(order.status)}>{ORDER_STATUS_LABEL[order.status as OrderStatus] ?? order.status}</Badge>{" "}
            <span className="ad-muted">Đặt lúc {fmtDateTime(order.placedAt)}</span>
          </p>
          {teamOrderActions(order.status as OrderStatus).length > 0 && (
            <div className="ad-row-actions" style={{ justifyContent: "flex-start", marginBottom: 12 }}>
              {teamOrderActions(order.status as OrderStatus).map((t) => (
                <button key={t.action} className={`ad-btn ${t.danger ? "danger" : "primary"}`} disabled={act.busy}
                  onClick={() => (t.needsReason ? setConfirm(t) : void act.run(() => run(t), `${t.label}: thành công`))}>
                  {t.label}
                </button>
              ))}
            </div>
          )}
          {order.cancelReason && <p className="ad-error">Lý do hủy/hoàn: {order.cancelReason}</p>}

          <h2>Giao đến</h2>
          <p>
            <b>{order.shipping.name}</b> · <a className="ad-link" href={`tel:${order.shipping.phone}`}>{toLocalPhone(order.shipping.phone)}</a><br />
            {order.shipping.addressLine}, {order.shipping.ward}, {order.shipping.province}
          </p>
          {order.customerNote && <p className="ad-muted">Ghi chú của khách: {order.customerNote}</p>}

          <h2>Thanh toán</h2>
          <p>
            {PAYMENT_METHOD_LABEL[order.paymentMethod as PaymentMethod] ?? order.paymentMethod} ·{" "}
            <Badge tone={paymentTone(order.paymentStatus)}>{PAYMENT_STATUS_LABEL[order.paymentStatus as PaymentStatus] ?? order.paymentStatus}</Badge>
          </p>

          <h2>Sản phẩm</h2>
          <ul>
            {(order.items ?? []).map((i, n) => (
              <li key={n}>{i.name}{i.variantName ? ` (${i.variantName})` : ""} × {i.quantity}: {formatVnd(i.lineTotal)}</li>
            ))}
          </ul>
          <dl className="ad-dl">
            <dt>Tạm tính</dt><dd>{formatVnd(order.subtotalAmount)}</dd>
            {order.voucherCode && <><dt>Mã giảm giá {order.voucherCode}</dt><dd>-{formatVnd(order.discountAmount)}</dd></>}
            <dt>Phí giao hàng</dt><dd>{order.shippingFee === 0 ? "Miễn phí" : formatVnd(order.shippingFee)}</dd>
            <dt>Tổng cộng</dt><dd><b>{formatVnd(order.totalAmount)}</b></dd>
          </dl>

          {(order.history ?? []).length > 0 && (
            <>
              <h2>Lịch sử</h2>
              <ul className="ad-timeline">
                {order.history!.filter((h) => h.fromStatus !== h.toStatus).map((h, n) => (
                  <li key={n}>
                    <span><b>{ORDER_STATUS_LABEL[h.toStatus as OrderStatus] ?? h.toStatus}</b> · {ACTOR_LABEL[h.actorType] ?? h.actorType}{h.note ? ` · ${h.note}` : ""}</span>
                    <span className="ad-muted">{fmtDateTime(h.at)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}

          {confirm && (
            <ConfirmModal title={confirm.label} danger={confirm.danger} confirmLabel={confirm.label} onClose={() => setConfirm(null)}
              message={<>Đơn <b>{order.code}</b> sẽ bị hủy, hàng đã giữ được trả về kho. Khách nhận thư báo hủy kèm lý do.</>}
              reason={{ label: "Lý do", required: true }}
              onConfirm={(reason) => run(confirm, reason)} />
          )}
        </>
      )}
    </Modal>
  );
}

/** Đơn hàng của team kinh doanh: đủ thông tin khách để chăm sóc, mở chi tiết để đổi trạng thái. */
export function TeamOrdersPage() {
  const fl = useListFilters({ q: "", status: "" });
  const list = useList<TeamOrder>("/me/orders", { page: fl.page, pageSize: fl.pageSize, sort: "-placedAt", q: fl.applied.q, filters: { status: fl.applied.status } });
  // Chuông thông báo mở thẳng đơn bằng ?open={id}.
  const [params, setParams] = useSearchParams();
  const openId = params.get("open");
  const open = (id: string | null) => setParams((p) => { const n = new URLSearchParams(p); if (id) n.set("open", id); else n.delete("open"); return n; }, { replace: !id });
  return (
    <>
      <div className="ad-head"><h1>Đơn hàng từ link của team</h1></div>
      <FilterBar onApply={fl.apply} onReset={fl.reset}>
        <Field label="Mã đơn, tên, SĐT"><input value={fl.filters.q} onChange={(e) => fl.setField("q", e.target.value)} placeholder="PV-..., tên hoặc SĐT" /></Field>
        <Field label="Trạng thái">
          <select value={fl.filters.status} onChange={(e) => fl.applyNow({ status: e.target.value })}>
            <option value="">Tất cả</option>{Object.entries(ORDER_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
      </FilterBar>
      <ErrorBox error={list.error} onRetry={list.reload} />
      <Loading loading={list.loading && !list.data} empty={!list.loading && !list.error && list.data?.items.length === 0} />
      {list.data && list.data.items.length > 0 && (
        <div className="ad-table-wrap">
          <table className="ad-table">
            <thead><tr><th>Mã đơn</th><th>Khách</th><th>Giao đến</th><th className="num">Tổng tiền</th><th>Trạng thái</th><th>Đặt lúc</th></tr></thead>
            <tbody>
              {list.data.items.map((o) => (
                <tr key={o.id}>
                  <td><button type="button" className="ad-link" onClick={() => open(o.id)}><b>{o.code}</b></button></td>
                  <td>{o.shipping.name}<div><a className="ad-link" href={`tel:${o.shipping.phone}`}>{toLocalPhone(o.shipping.phone)}</a></div></td>
                  <td>{o.shipping.ward}, {o.shipping.province}</td>
                  <td className="num">{formatVnd(o.totalAmount)}</td>
                  <td><Badge tone={statusTone(o.status)}>{ORDER_STATUS_LABEL[o.status as OrderStatus] ?? o.status}</Badge></td>
                  <td>{fmtDateTime(o.placedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager meta={list.data?.meta} onPage={fl.setPage} />
      {openId && <TeamOrderModal id={openId} onClose={() => open(null)} onChanged={list.reload} />}
    </>
  );
}
