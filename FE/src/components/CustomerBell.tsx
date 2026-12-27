import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { returnState } from "../lib/account";
import { NotificationBell } from "../admin/NotificationBell";
import { AdIcon } from "../admin/icons";
import "../admin/notification-bell.css";
import { buildCustomerNotices, type NoticeData } from "../lib/admin/notifications";
import { API_BASE } from "../lib/api";
import { customerAuth } from "../lib/customerAuth";
import type { PublicOrder } from "../lib/types";

/** Chuông thông báo của khách đã đăng nhập: đơn đổi trạng thái, Phúc Vị đã nhận tiền. Nghe luồng báo của đơn mình để tải lại ngay. */
export function CustomerBell({ userId }: { userId: string }) {
  const load = useCallback(async (): Promise<NoticeData> => {
    const r = await customerAuth.authed<PublicOrder[]>("/my-orders?pageSize=10&sort=-placedAt");
    return buildCustomerNotices(r.data);
  }, []);
  return <NotificationBell className="shop" load={load} live={customerAuth.freshAccessToken} liveUrl={`${API_BASE}/my-orders/stream`} userId={userId} scope="customer" heading="Thông báo đơn hàng" emptyText="Chưa có thông báo nào." />;
}

/** Chuông khi chưa đăng nhập tài khoản khách: bấm vào thì mời đăng nhập để nhận thông báo đơn hàng. */
export function GuestBell() {
  const [open, setOpen] = useState(false);
  const loginState = returnState(useLocation());
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);
  return (
    <div className="ad-bell shop" ref={box}>
      <button type="button" className="ad-bell-btn" onClick={() => setOpen((v) => !v)} aria-label="Thông báo" aria-expanded={open} data-tip="Thông báo">
        <AdIcon name="bell" size={20} />
      </button>
      {open && (
        <div className="ad-bell-panel" role="dialog" aria-label="Thông báo">
          <div className="ad-bell-head">Thông báo đơn hàng</div>
          <p className="ad-bell-empty">Đăng nhập để nhận thông báo khi đơn được xác nhận, đang giao, đã giao hoặc đã thanh toán.</p>
          <p className="ad-bell-empty" style={{ paddingTop: 0 }}><Link to="/login" state={loginState} onClick={() => setOpen(false)}>Đăng nhập</Link> · <Link to="/register" state={loginState} onClick={() => setOpen(false)}>Tạo tài khoản</Link></p>
        </div>
      )}
    </div>
  );
}
