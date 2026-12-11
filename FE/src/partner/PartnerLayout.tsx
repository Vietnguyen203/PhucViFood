import { useEffect } from "react";
import { Navigate, Outlet, useLocation } from "react-router";
import { returnState } from "../lib/account";
import { useAsync } from "../lib/useAsync";
import { ApiError } from "../lib/api";
import { AFFILIATE_STATUS_LABEL } from "../lib/admin/types";
import type { PartnerProfile } from "../lib/partner";
import { AdminProvider, useAdmin } from "../admin/AdminContext";
import { AppShell, type NavGroup } from "../admin/AppShell";
import { PartnerBell } from "../admin/NotificationBell";
import type { AdIconName } from "../admin/icons";
import { formatTitle } from "../lib/pageTitle";
import { useRobotsMeta } from "../lib/seo";
import { ErrorBox, Loading } from "../admin/ui";
import type { PartnerContext } from "./partnerContext";
import { ProfileForm } from "./ProfilePage";
import "../admin/admin.css";

/** Menu khu CTV, chia nhóm như khu quản trị. Chưa được duyệt thì chỉ có mục Hồ sơ. */
const NAV: NavGroup[] = [
  { group: "Số liệu", items: [["/affiliate/account", "Tổng quan"]] },
  { group: "Bán hàng", items: [["/affiliate/account/links", "Link giới thiệu"], ["/affiliate/account/orders", "Đơn hàng"], ["/affiliate/account/customers", "Khách hàng"]] },
  { group: "Thu nhập", items: [["/affiliate/account/commissions", "Hoa hồng"], ["/affiliate/account/payouts", "Chi trả và khoản trừ"]] },
  { group: "Tài khoản", items: [["/affiliate/account/profile", "Hồ sơ"]] },
];
/** Team Kinh Doanh: hoa hồng theo kỳ thay cho hoa hồng từng đơn và yêu cầu rút tiền. */
const TEAM_NAV: NavGroup[] = NAV.map((g) => (g.group === "Thu nhập" ? { ...g, items: [["/affiliate/account/team-commission", "Hoa hồng theo kỳ"]] } : g));
const TEAM_ONLY_HIDDEN = ["/affiliate/account/commissions", "/affiliate/account/payouts"];
const PENDING_NAV: NavGroup[] = [{ group: "Tài khoản", items: [["/affiliate/account", "Hồ sơ"]] }];
/** Icon từng mục: dùng khi menu thu gọn thành dải icon trên máy tính. */
const ICONS: Record<string, AdIconName> = {
  "/affiliate/account": "dashboard", "/affiliate/account/links": "link", "/affiliate/account/orders": "bag", "/affiliate/account/customers": "users",
  "/affiliate/account/commissions": "coins", "/affiliate/account/payouts": "wallet", "/affiliate/account/profile": "user", "/affiliate/account/team-commission": "coins",
};

function Shell() {
  useRobotsMeta();
  const { session, adm } = useAdmin();
  const location = useLocation();
  const { pathname } = location;
  const team = session?.user.role === "TEAM";
  const areaName = team ? "Team Kinh Doanh" : "Cộng tác viên";
  const section = [...NAV, ...TEAM_NAV].flatMap((g) => g.items).filter(([to]) => pathname === to || pathname.startsWith(to + "/")).sort((a, b) => b[0].length - a[0].length)[0];
  useEffect(() => { document.title = formatTitle(`${section ? section[1] : "Hồ sơ"} (${areaName.toLowerCase()})`); }, [section, areaName]);
  // Hồ sơ CTV: 404 nghĩa là tài khoản mới đăng ký, chưa điền hồ sơ.
  const state = useAsync(async (signal) => {
    try { return (await adm<PartnerProfile>("/me/affiliate", { signal })).data; } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  }, [session?.user.id]);
  if (!session) return <Navigate to="/login" replace state={returnState(location)} />;

  const profile = state.data;
  const active = profile?.status === "ACTIVE";
  // Team vào nhầm trang hoa hồng từng đơn / rút tiền (vd link cũ) thì chuyển sang hoa hồng theo kỳ.
  if (active && profile?.isTeam && TEAM_ONLY_HIDDEN.some((p) => pathname === p || pathname.startsWith(p + "/"))) return <Navigate to="/affiliate/account/team-commission" replace />;
  if (active && profile && !profile.isTeam && pathname.startsWith("/affiliate/account/team-commission")) return <Navigate to="/affiliate/account" replace />;
  return (
    <AppShell area={areaName} nav={active ? (profile?.isTeam ? TEAM_NAV : NAV) : PENDING_NAV} rootPath="/affiliate/account" icons={active ? ICONS : undefined} bell={active ? <PartnerBell team={profile?.isTeam} /> : undefined}>
      <ErrorBox error={state.error} onRetry={state.reload} />
      {state.loading && profile === undefined ? <Loading loading /> : null}
      {profile === null && <ProfileForm onSaved={state.reload} />}
      {profile && !active && (
        <>
          <div className={`ad-info`}>
            Trạng thái hồ sơ: <b>{AFFILIATE_STATUS_LABEL[profile.status] ?? profile.status}</b>.{" "}
            {profile.status === "PENDING" ? "Phúc Vị sẽ duyệt hồ sơ và liên hệ bạn. Sau khi được duyệt bạn có thể tạo link giới thiệu." : profile.status === "REJECTED" ? "Hồ sơ chưa được chấp nhận." : "Tài khoản đang tạm ngưng, vui lòng liên hệ Phúc Vị."}
            {profile.note && <> Ghi chú: {profile.note}</>}
          </div>
          <ProfileForm profile={profile} onSaved={state.reload} />
        </>
      )}
      {profile && active && <Outlet context={{ profile, reload: state.reload } satisfies PartnerContext} />}
    </AppShell>
  );
}

export function PartnerRoot() {
  return <AdminProvider role={["AFFILIATE", "TEAM"]} sessionKey="pv.partner.session"><Outlet /></AdminProvider>;
}

export default Shell;
