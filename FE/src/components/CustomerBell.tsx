import { useCallback } from "react";
import { NotificationBell } from "../admin/NotificationBell";
import { buildCustomerNotices, type NoticeData } from "../lib/admin/notifications";
import { customerAuth } from "../lib/customerAuth";
import type { PublicOrder } from "../lib/types";

/** Chuông thông báo của khách đã đăng nhập: đơn đổi trạng thái, Phúc Vị đã nhận tiền. */
export function CustomerBell({ userId }: { userId: string }) {
  const load = useCallback(async (): Promise<NoticeData> => {
    const r = await customerAuth.authed<PublicOrder[]>("/my-orders?pageSize=10&sort=-placedAt");
    return buildCustomerNotices(r.data);
  }, []);
  return <NotificationBell className="shop" load={load} userId={userId} scope="customer" heading="Thông báo đơn hàng" emptyText="Chưa có thông báo nào." />;
}
