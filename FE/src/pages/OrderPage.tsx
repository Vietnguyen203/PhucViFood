import { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useParams } from "react-router";
import { HomeFooter } from "../components/SiteFooter";
import { HomeHeader } from "../components/SiteHeader";
import { ApiError, describeError } from "../lib/api";
import { formatVnd } from "../lib/money";
import { returnState } from "../lib/account";
import { customerAuth } from "../lib/customerAuth";
import { cancelOrder, confirmReceived, fetchMyOrder, requestPayUrl } from "../lib/orders";
import { isPaymentGatewayUrl, paymentStatusLabel, transferQrUrl } from "../lib/payment";
import type { OrderStatus, PaymentStatus, PublicOrder } from "../lib/types";
import { useAsync } from "../lib/useAsync";
import { useDocumentTitle } from "../lib/pageTitle";
import "../home.css";

export const STATUS_LABEL: Record<OrderStatus, string> = {
  PLACED: "Đã đặt hàng", CONFIRMED: "Đã xác nhận", SHIPPING: "Đang giao hàng", DELIVERED: "Đã giao hàng",
  COMPLETED: "Hoàn tất", CANCELLED: "Đã hủy", RETURNED: "Đã hoàn trả",
};
export const PAYMENT_LABEL: Record<PaymentStatus, string> = {
  PENDING: "Thanh toán khi nhận hàng", UNPAID: "Chờ chuyển khoản", PAID: "Đã thanh toán", REFUNDED: "Đã hoàn tiền",
};

/** Các bước bình thường của một đơn, để vẽ tiến trình. Đơn hủy hoặc hoàn trả hiển thị riêng. */
const STEPS: OrderStatus[] = ["PLACED", "CONFIRMED", "SHIPPING", "DELIVERED", "COMPLETED"];

const fmtDate = (iso: string) => new Date(iso).toLocaleString("vi-VN", { hour12: false });

function loadMessage(e: unknown): string {
  if (e instanceof ApiError && e.status === 404) return "Không tìm thấy đơn hàng này trong tài khoản của bạn.";
  return describeError(e);
}

function OrderDetail({ order, onChange }: { order: PublicOrder; onChange: (o: PublicOrder) => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const t = order.transferInstructions;
  const canCancel = order.status === "PLACED" || order.status === "CONFIRMED";
  const canConfirm = order.status === "DELIVERED";
  const stepIndex = STEPS.indexOf(order.status);
  const online = order.onlinePayment && canCancel ? order.onlinePayment : null; // đơn VNPay chưa trả và còn giữ hàng
  const [justPaid, setJustPaid] = useState(false);

  // Đang chờ chuyển khoản: hỏi lại trạng thái mỗi 5 giây (khi tab đang mở) để vừa nhận tiền là trang đổi ngay sang "Đã thanh toán"
  // (cửa hàng bật xác nhận tự động qua SePay). Dừng khi đơn hết chờ hoặc rời trang.
  useEffect(() => {
    if (!t || !canCancel) return;
    let stopped = false;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      void fetchMyOrder(order.code).then((fresh) => {
        if (stopped || fresh.paymentStatus === order.paymentStatus) return;
        if (fresh.paymentStatus === "PAID") setJustPaid(true);
        onChange(fresh);
      }).catch(() => { /* lỗi mạng tạm thời: lần sau hỏi lại */ });
    }, 5000);
    return () => { stopped = true; window.clearInterval(timer); };
  }, [t, canCancel, order.code, order.paymentStatus, onChange]);

  /** Lấy link mới (có chữ ký, hết hạn theo đơn) rồi đưa khách sang cổng thanh toán. */
  async function payNow() {
    setBusy(true);
    setMessage(null);
    try {
      const url = await requestPayUrl(order.code);
      if (!isPaymentGatewayUrl(url)) throw new Error("Không mở được cổng thanh toán, vui lòng thử lại sau.");
      window.location.assign(url);
    } catch (e) {
      setMessage(describeError(e));
      setBusy(false);
    }
  }

  async function act(fn: () => Promise<PublicOrder>) {
    setBusy(true);
    setMessage(null);
    try { onChange(await fn()); setCancelling(false); } catch (e) { setMessage(describeError(e)); } finally { setBusy(false); }
  }

  return (
    <div className="shop-card shop-order">
      <header>
        <div>
          <small>Mã đơn hàng</small>
          <h2>{order.code}</h2>
          <span>Đặt lúc {fmtDate(order.placedAt)}</span>
        </div>
        <div className="shop-badges">
          <b className={`status ${order.status.toLowerCase()}`}>{STATUS_LABEL[order.status]}</b>
          <b className="pay">{paymentStatusLabel(order)}</b>
        </div>
      </header>

      {stepIndex >= 0 ? (
        <ol className="shop-steps" aria-label="Tiến trình đơn hàng">
          {STEPS.map((s, i) => <li key={s} className={i <= stepIndex ? "done" : ""}><span>{i + 1}</span>{STATUS_LABEL[s]}</li>)}
        </ol>
      ) : (
        <p className="shop-note">{order.status === "CANCELLED" ? `Đơn hàng đã bị hủy${order.cancelledAt ? ` lúc ${fmtDate(order.cancelledAt)}` : ""}.` : "Đơn hàng đã được hoàn trả."}</p>
      )}

      {online && (
        <section className="shop-transfer">
          <h3>Thanh toán online qua VNPay</h3>
          <p>Đơn của bạn đang chờ thanh toán {formatVnd(order.totalAmount)}.{online.dueAt && <> Đơn sẽ <b>tự động hủy</b> nếu chưa thanh toán trước <b>{fmtDate(online.dueAt)}</b>.</>}</p>
          <button className="shop-btn primary" disabled={busy} onClick={() => void payNow()}>{busy ? "Đang chuyển tới VNPay..." : "Thanh toán qua VNPay"}</button>
          {message && <p className="shop-error" role="alert">{message}</p>}
        </section>
      )}

      {justPaid && <p className="shop-paid-banner" role="status">Đã nhận thanh toán. Cảm ơn bạn! Phúc Vị sẽ chuẩn bị và giao hàng sớm nhất.</p>}

      {t && (
        <section className="shop-transfer">
          <h3>Thông tin chuyển khoản</h3>
          <div className="shop-transfer-qr">
            <img src={transferQrUrl(t)} alt={`Mã QR chuyển khoản ${formatVnd(t.amount)} cho đơn ${order.code}`} width={220} height={220} loading="lazy" />
            <span>Mở ứng dụng ngân hàng, quét mã để chuyển đúng số tiền và nội dung. Trang này tự cập nhật khi nhận được tiền.</span>
          </div>
          <dl>
            <div><dt>Ngân hàng</dt><dd>{t.bankName}</dd></div>
            <div><dt>Số tài khoản</dt><dd>{t.accountNo}</dd></div>
            <div><dt>Chủ tài khoản</dt><dd>{t.accountHolder}</dd></div>
            <div><dt>Số tiền</dt><dd>{formatVnd(t.amount)}</dd></div>
            <div><dt>Nội dung chuyển khoản</dt><dd><b>{t.content}</b></dd></div>
          </dl>
          <p>Vui lòng ghi đúng nội dung chuyển khoản là mã đơn để được xác nhận nhanh.{t.dueAt && <> Đơn sẽ <b>tự động hủy</b> nếu chưa thanh toán trước <b>{fmtDate(t.dueAt)}</b>.</>}</p>
        </section>
      )}

      <section>
        <h3>Sản phẩm</h3>
        <table className="shop-table">
          <thead><tr><th>Sản phẩm</th><th>Đơn giá</th><th>SL</th><th>Thành tiền</th></tr></thead>
          <tbody>
            {(order.items ?? []).map((i) => (
              <tr key={i.productId}><td>{i.name}</td><td>{formatVnd(i.unitPrice)}</td><td>{i.quantity}</td><td>{formatVnd(i.lineTotal)}</td></tr>
            ))}
          </tbody>
        </table>
        <dl className="shop-totals">
          <div><dt>Tạm tính</dt><dd>{formatVnd(order.subtotalAmount)}</dd></div>
          {(order.discountAmount ?? 0) > 0 && <div><dt>Mã giảm giá{order.voucherCode ? ` ${order.voucherCode}` : ""}</dt><dd>-{formatVnd(order.discountAmount ?? 0)}</dd></div>}
          <div><dt>Phí giao hàng</dt><dd>{order.shippingFee === 0 ? "Miễn phí" : formatVnd(order.shippingFee)}</dd></div>
          <div className="total"><dt>Tổng cộng</dt><dd>{formatVnd(order.totalAmount)}</dd></div>
        </dl>
      </section>

      <section>
        <h3>Giao đến</h3>
        <p className="shop-address"><b>{order.shipping.name}</b> · {order.shipping.phone}<br />{order.shipping.addressLine}, {order.shipping.ward}, {order.shipping.province}</p>
      </section>

      {order.history && order.history.length > 0 && (
        <section>
          <h3>Lịch sử</h3>
          <ul className="shop-history">
            {order.history.map((h, i) => <li key={i}><b>{STATUS_LABEL[h.status]}</b><span>{fmtDate(h.at)}</span></li>)}
          </ul>
        </section>
      )}

      {(canCancel || canConfirm) && (
        <section className="shop-actions">
          {canConfirm && <button className="shop-btn primary" disabled={busy} onClick={() => act(() => confirmReceived(order.code))}>Tôi đã nhận được hàng</button>}
          {canCancel && !cancelling && <button className="shop-btn" disabled={busy} onClick={() => setCancelling(true)}>Hủy đơn hàng</button>}
          {canCancel && cancelling && (
            <div className="shop-cancel">
              <label className="shop-field"><span>Lý do hủy (không bắt buộc)</span><input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={255} /></label>
              <div>
                <button className="shop-btn danger" disabled={busy} onClick={() => act(() => cancelOrder(order.code, reason))}>{busy ? "Đang hủy..." : "Xác nhận hủy đơn"}</button>
                <button className="shop-btn" disabled={busy} onClick={() => setCancelling(false)}>Không hủy</button>
              </div>
            </div>
          )}
          {message && <p className="shop-error" role="alert">{message}</p>}
        </section>
      )}
    </div>
  );
}

/** Chi tiết một đơn của khách đã đăng nhập (đặt xong, từ thư báo, từ trang tài khoản). Danh sách đơn ở trang tài khoản. */
export default function OrderPage() {
  const { code } = useParams();
  const location = useLocation();
  if (!customerAuth.session()) return <Navigate to="/login" replace state={returnState(location)} />;
  if (!code) return <Navigate to="/account" replace />;
  const justPlaced = Boolean((location.state as { justPlaced?: boolean } | null)?.justPlaced);
  return <MyOrder key={code} code={code} justPlaced={justPlaced} />;
}

function MyOrder({ code, justPlaced }: { code: string; justPlaced: boolean }) {
  useDocumentTitle(`Đơn hàng ${code.toUpperCase()}`);
  const location = useLocation();
  const { data, error, loading, reload } = useAsync((signal) => fetchMyOrder(code, signal), [code]);
  // Sau khi hủy, xác nhận hoặc nhận tiền: dùng bản mới API trả về, không tải lại cả trang.
  const [fresh, setFresh] = useState<PublicOrder | null>(null);
  useEffect(() => setFresh(null), [data]);
  const order = fresh ?? data ?? null;
  if (error instanceof ApiError && error.status === 401) return <Navigate to="/login" replace state={returnState(location)} />;

  return (
    <div className="home-page">
      <HomeHeader />
      <main className="shop-page shop-orders">
        {justPlaced && order && order.status === "PLACED" && (
          <div className="shop-success" role="status">
            <strong>Đặt hàng thành công!</strong>
            <span>Cảm ơn bạn. Phúc Vị đã gửi thư xác nhận và sẽ báo qua email mỗi khi đơn đổi trạng thái.</span>
          </div>
        )}
        <h1 className="shop-title">Đơn hàng {code.toUpperCase()}</h1>
        {loading && !order && <p className="shop-note">Đang tải đơn hàng...</p>}
        {!!error && !order && (
          <div className="shop-error" role="alert"><p>{loadMessage(error)}</p>{!(error instanceof ApiError && error.status === 404) && <button className="shop-btn" onClick={reload}>Thử lại</button>}</div>
        )}
        {order && <OrderDetail order={order} onChange={setFresh} />}
        <p><Link className="shop-link" to="/account">Xem tất cả đơn hàng của tôi</Link> · <Link className="shop-link" to="/">Về trang chủ</Link></p>
      </main>
      <HomeFooter />
    </div>
  );
}
