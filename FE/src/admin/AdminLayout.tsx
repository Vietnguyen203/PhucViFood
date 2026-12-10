import { useEffect } from "react";
import { Navigate, Outlet, useLocation } from "react-router";
import { AdminProvider, useAdmin } from "./AdminContext";
import { formatTitle } from "../lib/pageTitle";
import { AppShell, type NavGroup } from "./AppShell";
import { AdminBell } from "./NotificationBell";
import type { AdIconName } from "./icons";
import { useRobotsMeta } from "../lib/seo";
import "./admin.css";

const NAV: NavGroup[] = [
  { group: "Tổng quan", items: [["/admin", "Tổng quan"], ["/admin/reports", "Báo cáo"], ["/admin/sources", "Nguồn đơn hàng"]] },
  { group: "Bán hàng", items: [["/admin/orders", "Đơn hàng"], ["/admin/vouchers", "Mã giảm giá"], ["/admin/bank-transactions", "Giao dịch ngân hàng"], ["/admin/care-queue", "Hàng chờ CSKH"], ["/admin/consultations", "Yêu cầu tư vấn"], ["/admin/customers", "Khách hàng"]] },
  { group: "Sản phẩm", items: [["/admin/products", "Sản phẩm"], ["/admin/categories", "Danh mục"]] },
  { group: "Nội dung", items: [["/admin/banners", "Banner trang chủ"], ["/admin/shortcuts", "Ô tròn trang chủ"], ["/admin/articles", "Bài viết"], ["/admin/landing-pages", "Landing page"], ["/admin/brand-story", "Câu chuyện thương hiệu"], ["/admin/info-pages", "Trang thông tin"], ["/admin/side-rails", "Dải dọc hai bên"], ["/admin/creators", "KOL / KOC"], ["/admin/videos", "Video"]] },
  { group: "Cộng tác viên", items: [["/admin/affiliates", "Cộng tác viên"], ["/admin/commissions", "Hoa hồng"], ["/admin/payout-requests", "Yêu cầu rút tiền"], ["/admin/payouts", "Đợt chi trả"], ["/admin/adjustments", "Khoản trừ"]] },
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
  "group:Tổng quan": "dashboard", "/admin": "dashboard", "/admin/reports": "chart", "/admin/sources": "link",
  "group:Bán hàng": "bag", "/admin/orders": "bag", "/admin/vouchers": "ticket", "/admin/bank-transactions": "bank", "/admin/care-queue": "headset", "/admin/consultations": "phoneIn", "/admin/customers": "users",
  "group:Sản phẩm": "stock", "/admin/products": "stock", "/admin/categories": "tag",
  "group:Nội dung": "image", "/admin/banners": "image", "/admin/shortcuts": "circles", "/admin/articles": "ledger", "/admin/landing-pages": "layout",
  "/admin/brand-story": "book", "/admin/info-pages": "layout", "/admin/side-rails": "columns", "/admin/creators": "star", "/admin/videos": "video",
  "group:Cộng tác viên": "users", "/admin/affiliates": "users", "/admin/commissions": "coins", "/admin/payout-requests": "inbox", "/admin/payouts": "wallet", "/admin/adjustments": "minus",
  "group:Chăm sóc khách hàng": "headset",
  "group:Hệ thống": "gear", "/admin/accounts": "userCog", "/admin/settings": "gear",
};

function Shell() {
  useRobotsMeta();
  const { session, readOnly } = useAdmin();
  const { pathname } = useLocation();
  const nav = readOnly ? SUPPORT_NAV : NAV;
  const section = nav.flatMap((g) => g.items).filter(([to]) => pathname === to || pathname.startsWith(to + "/")).sort((a, b) => b[0].length - a[0].length)[0];
  useEffect(() => { document.title = formatTitle(`${section ? section[1] : "Quản trị"} (${readOnly ? "CSKH" : "quản trị"})`); }, [section, readOnly]);
  if (!session) return <Navigate to="/login" replace />;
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
