import { useEffect } from "react";
import { Navigate, Outlet, useLocation } from "react-router";
import { returnState } from "../lib/account";
import { AdminProvider, useAdmin } from "./AdminContext";
import { formatTitle } from "../lib/pageTitle";
import { AppShell, type NavGroup } from "./AppShell";
import { AdminBell } from "./NotificationBell";
import type { AdIconName } from "./icons";
import { useRobotsMeta } from "../lib/seo";
import "./admin.css";

const NAV: NavGroup[] = [
  { group: "Số liệu", items: [["/admin", "Tổng quan"], ["/admin/reports", "Báo cáo"], ["/admin/sources", "Nguồn đơn hàng"]] },
  { group: "Đơn & thanh toán", items: [["/admin/orders", "Đơn hàng"], ["/admin/bank-transactions", "Giao dịch ngân hàng"], ["/admin/vouchers", "Mã giảm giá"]] },
  { group: "Chăm sóc khách hàng", items: [["/admin/care-queue", "Hàng chờ CSKH"], ["/admin/consultations", "Yêu cầu tư vấn"], ["/admin/customers", "Khách hàng"]] },
  { group: "Hàng hóa", items: [["/admin/products", "Sản phẩm"], ["/admin/categories", "Danh mục"]] },
  { group: "Trang chủ", items: [["/admin/banners", "Banner trang chủ"], ["/admin/shortcuts", "Ô tròn trang chủ"], ["/admin/side-rails", "Quảng cáo"], ["/admin/creators", "KOL / KOC"], ["/admin/videos", "Video"]] },
  { group: "Bài viết & trang", items: [["/admin/articles", "Bài viết"], ["/admin/landing-pages", "Landing page"], ["/admin/brand-story", "Câu chuyện thương hiệu"], ["/admin/info-pages", "Chính sách & giới thiệu"]] },
  { group: "Chương trình CTV", items: [["/admin/affiliates", "Cộng tác viên"], ["/admin/commissions", "Hoa hồng"], ["/admin/team-commission", "Hoa hồng team"], ["/admin/payout-requests", "Yêu cầu rút tiền"], ["/admin/payouts", "Đợt chi trả"], ["/admin/adjustments", "Khoản trừ"]] },
  { group: "Hệ thống", items: [["/admin/accounts", "Tài khoản"], ["/admin/settings", "Cấu hình bán hàng"]] },
];

/** Menu của tài khoản CSKH (SUPPORT): chỉ xem đơn hàng và khách hàng; máy chủ cũng chặn các API khác. */
const SUPPORT_NAV: NavGroup[] = [
  { group: "Chăm sóc khách hàng", items: [["/admin/orders", "Đơn hàng"], ["/admin/customers", "Khách hàng"]] },
];
const SUPPORT_HOME = "/admin/orders";
/** CSKH chỉ vào được các trang này (và trang con, vd chi tiết đơn). */
const supportAllowed = (pathname: string) => SUPPORT_NAV[0].items.some(([to]) => pathname === to || pathname.startsWith(to + "/"));

/** Icon từng mục và từng nhóm (khoá `group:<tên nhóm>`): dùng khi menu thu gọn thành dải icon trên máy tính. */
const ICONS: Record<string, AdIconName> = {
  "group:Số liệu": "chart", "/admin": "dashboard", "/admin/reports": "chart", "/admin/sources": "link",
  "group:Đơn & thanh toán": "bag", "/admin/orders": "bag", "/admin/bank-transactions": "bank", "/admin/vouchers": "ticket",
  "group:Chăm sóc khách hàng": "headset", "/admin/care-queue": "headset", "/admin/consultations": "phoneIn", "/admin/customers": "users",
  "group:Hàng hóa": "store", "/admin/products": "stock", "/admin/categories": "tag",
  "group:Trang chủ": "image", "/admin/banners": "image", "/admin/shortcuts": "circles", "/admin/side-rails": "columns", "/admin/creators": "star", "/admin/videos": "video",
  "group:Bài viết & trang": "ledger", "/admin/articles": "ledger", "/admin/landing-pages": "layout", "/admin/brand-story": "book", "/admin/info-pages": "layout",
  "group:Chương trình CTV": "coins", "/admin/affiliates": "users", "/admin/commissions": "coins", "/admin/team-commission": "calendar", "/admin/payout-requests": "inbox", "/admin/payouts": "wallet", "/admin/adjustments": "minus",
  "group:Hệ thống": "gear", "/admin/accounts": "userCog", "/admin/settings": "gear",
};

function Shell() {
  useRobotsMeta();
  const { session, readOnly } = useAdmin();
  const location = useLocation();
  const { pathname } = location;
  const nav = readOnly ? SUPPORT_NAV : NAV;
  const section = nav.flatMap((g) => g.items).filter(([to]) => pathname === to || pathname.startsWith(to + "/")).sort((a, b) => b[0].length - a[0].length)[0];
  useEffect(() => { document.title = formatTitle(`${section ? section[1] : "Quản trị"} (${readOnly ? "CSKH" : "quản trị"})`); }, [section, readOnly]);
  if (!session) return <Navigate to="/login" replace state={returnState(location)} />;
  if (readOnly) {
    if (!supportAllowed(pathname)) return <Navigate to={SUPPORT_HOME} replace />;
    return <AppShell area="CSKH" nav={SUPPORT_NAV} rootPath="/admin" collapsible icons={ICONS}><Outlet /></AppShell>;
  }
  return <AppShell area="Quản trị" nav={NAV} rootPath="/admin" bell={<AdminBell />} collapsible icons={ICONS}><Outlet /></AppShell>;
}

/** Vai trò vào được khu quản trị: quản trị viên và CSKH (CSKH chỉ thấy đơn hàng, khách hàng). */
const ADMIN_AREA_ROLES = ["ADMIN", "SUPPORT"];

/** Gốc của khu quản trị: cấp ngữ cảnh đăng nhập cho cả trang đăng nhập lẫn các trang trong khung. */
export function AdminRoot() {
  return <AdminProvider role={ADMIN_AREA_ROLES}><Outlet /></AdminProvider>;
}

export default Shell;
