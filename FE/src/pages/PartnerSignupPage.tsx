import { useState } from "react";
import { Navigate, useNavigate } from "react-router";
import { AdminProvider, useAdmin } from "../admin/AdminContext";
import { ErrorBox, Loading, Toasts } from "../admin/ui";
import { HomeFooter } from "../components/SiteFooter";
import { HomeHeader } from "../components/SiteHeader";
import { RegisterSheet } from "../components/RegisterSheet";
import { createSessionStore } from "../lib/admin/auth";
import { AFFILIATE_STATUS_LABEL } from "../lib/admin/types";
import { CUSTOMER_KEY, PARTNER_KEY } from "../lib/account";
import { ApiError } from "../lib/api";
import type { PartnerProfile } from "../lib/partner";
import { useDocumentTitle } from "../lib/pageTitle";
import { safeStorage } from "../lib/storage";
import { useAsync } from "../lib/useAsync";
import { ProfileForm } from "../partner/ProfilePage";
import "../home.css";

const store = safeStorage();

/** Bước 2: tài khoản khách điền phiếu hồ sơ CTV; đã gửi thì xem trạng thái và sửa thông tin nhận tiền. */
function ProfileStep() {
  const { adm, session } = useAdmin();
  const state = useAsync(async (signal) => {
    try { return (await adm<PartnerProfile>("/me/affiliate", { signal })).data; } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  }, [session?.user.id]);
  const p = state.data;
  return (
    <>
      <ErrorBox error={state.error} onRetry={state.reload} />
      {state.loading && p === undefined && <Loading loading />}
      {p === null && <ProfileForm onSaved={state.reload} />}
      {p && (
        <>
          <div className="ad-info ad-sheet-status">
            Hồ sơ cộng tác viên: <b>{AFFILIATE_STATUS_LABEL[p.status] ?? p.status}</b>.{" "}
            {p.status === "PENDING" ? "Phúc Vị sẽ duyệt và gửi thư cho bạn. Trong lúc chờ, bạn vẫn mua hàng bình thường bằng tài khoản này."
              : p.status === "ACTIVE" ? "Hồ sơ đã được duyệt: đăng xuất rồi đăng nhập lại để vào khu cộng tác viên."
              : p.status === "REJECTED" ? "Hồ sơ chưa được duyệt. Liên hệ Phúc Vị nếu cần biết thêm." : "Tài khoản đang tạm ngưng, vui lòng liên hệ Phúc Vị."}
          </div>
          <ProfileForm profile={p} onSaved={state.reload} />
        </>
      )}
    </>
  );
}

/**
 * Đăng ký cộng tác viên (/affiliate/register), hai bước trên dạng phiếu: tạo tài khoản KHÁCH, rồi điền phiếu hồ sơ và ảnh CCCD.
 * Admin duyệt thì tài khoản tự thành CTV và người dùng nhận thư báo (máy chủ lo). Đã là CTV thì vào thẳng khu CTV.
 */
export default function PartnerSignupPage() {
  useDocumentTitle("Đăng ký cộng tác viên");
  const navigate = useNavigate();
  const [tick, setTick] = useState(0); // đổi khi vừa tạo tài khoản: dựng lại AdminProvider để nhận phiên mới
  if (createSessionStore(store, PARTNER_KEY).load()) return <Navigate to="/affiliate/account" replace />;
  const customer = createSessionStore(store, CUSTOMER_KEY).load();

  return (
    <div className="home-page">
      <HomeHeader />
      <main className="shop-page ad-vars ad-sheet-page">
        {!customer ? (
          <RegisterSheet kind="partner" onDone={(to) => { if (to === "/account") setTick((t) => t + 1); else navigate(to, { replace: true }); }} />
        ) : (
          <AdminProvider key={tick} role="CUSTOMER" sessionKey={CUSTOMER_KEY}>
            <ProfileStep />
            <Toasts />
          </AdminProvider>
        )}
      </main>
      <HomeFooter />
    </div>
  );
}
