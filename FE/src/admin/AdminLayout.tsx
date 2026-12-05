import { useEffect } from "react";
import { Navigate, Outlet, useLocation } from "react-router";
import { AdminProvider, useAdmin } from "./AdminContext";
import { formatTitle } from "../lib/pageTitle";
import { AppShell, type NavGroup } from "./AppShell";
import { AdminBell } from "./NotificationBell";
import { useRobotsMeta } from "../lib/seo";
import "./admin.css";

const NAV: NavGroup[] = [
  { group: "Tổng quan", items: [["/admin", "Tổng quan"], ["/admin/reports", "Báo cáo"]] },
  { group: "Bán hàng", items: [["/admin/orders", "Đơn hàng"], ["/admin/vouchers", "Mã giảm giá"], ["/admin/bank-transactions", "Giao dịch ngân hàng"], ["/admin/care-queue", "Hàng chờ CSKH"], ["/admin/customers", "Khách hàng"]] },
  { group: "Sản phẩm", items: [["/admin/products", "Sản phẩm"], ["/admin/categories", "Danh mục"]] },
  { group: "Nội dung", items: [["/admin/banners", "Banner trang chủ"], ["/admin/shortcuts", "Ô tròn trang chủ"], ["/admin/articles", "Bài viết"], ["/admin/landing-pages", "Landing page"], ["/admin/brand-story", "Câu chuyện thương hiệu"], ["/admin/side-rails", "Dải dọc hai bên"], ["/admin/creators", "KOL / KOC"], ["/admin/videos", "Video trang chủ"]] },
  { group: "Cộng tác viên", items: [["/admin/affiliates", "Cộng tác viên"], ["/admin/commissions", "Hoa hồng"], ["/admin/payout-requests", "Yêu cầu rút tiền"], ["/admin/payouts", "Đợt chi trả"], ["/admin/adjustments", "Khoản trừ"]] },
  { group: "Hệ thống", items: [["/admin/accounts", "Tài khoản"], ["/admin/settings", "Cấu hình bán hàng"]] },
];

function Shell() {
  useRobotsMeta();
  const { session } = useAdmin();
  const { pathname } = useLocation();
  const section = NAV.flatMap((g) => g.items).filter(([to]) => pathname === to || pathname.startsWith(to + "/")).sort((a, b) => b[0].length - a[0].length)[0];
  useEffect(() => { document.title = formatTitle(`${section ? section[1] : "Quản trị"} (quản trị)`); }, [section]);
  if (!session) return <Navigate to="/login" replace />;
  return <AppShell area="Quản trị" nav={NAV} rootPath="/admin" bell={<AdminBell />} collapsible><Outlet /></AppShell>;
}

/** Gốc của khu quản trị: cấp ngữ cảnh đăng nhập cho cả trang đăng nhập lẫn các trang trong khung. */
export function AdminRoot() {
  return <AdminProvider><Outlet /></AdminProvider>;
}

export default Shell;
