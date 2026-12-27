import { useState, type FormEvent, type ReactNode } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { HomeFooter } from "../components/SiteFooter";
import { HomeHeader } from "../components/SiteHeader";
import { RegisterSheet } from "../components/RegisterSheet";
import { authErrorMessage, safeReturnPath, signedInTo, signIn } from "../lib/account";
import { api } from "../lib/api";
import { useDocumentTitle } from "../lib/pageTitle";
import { passwordIssues } from "../lib/partnerAuth";
import { authStorage } from "../lib/storage";
import "../home.css";
import { PasswordInput } from "../components/PasswordInput";
import { SuccessCheck } from "../components/SuccessCheck";

const store = authStorage();

function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <label className={`shop-field${error ? " invalid" : ""}`}>
      <span>{label}</span>
      {children}
      {hint && !error && <small>{hint}</small>}
      {error && <em role="alert">{error}</em>}
    </label>
  );
}

type Mode = "login" | "register" | "register-partner";

/**
 * Đăng nhập (mọi vai trò, tự vào đúng khu) và hai kiểu đăng ký cùng một khung:
 * "register" cho khách mua hàng (/register), "register-partner" cho cộng tác viên (/affiliate/register).
 */
function AuthForm({ mode }: { mode: Mode }) {
  const isPartner = mode === "register-partner";
  useDocumentTitle(isPartner ? "Đăng ký cộng tác viên" : mode === "register" ? "Đăng ký tài khoản" : "Đăng nhập");
  const navigate = useNavigate();
  const routeState = useLocation().state as { passwordReset?: boolean; from?: unknown } | null;
  const passwordReset = Boolean(routeState?.passwordReset);
  // Trang khách đang xem trước khi bấm đăng nhập (vd trang sản phẩm): xong thì quay lại đó.
  const from = safeReturnPath(routeState?.from);
  const keepFrom = from ? { from } : undefined;
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const isRegister = mode !== "login";
  // Chỉ xét lúc mở trang (đã đăng nhập sẵn thì vào khu của mình). Không xét lại sau khi vừa đăng nhập ở đây: lần vẽ lại lúc tắt
  // "Đang xử lý" chạy trước khi chuyển trang xong, nếu xét lại sẽ đá sang trang tài khoản thay vì trang khách đang xem.
  const [already] = useState(() => signedInTo(store));
  if (already) return <Navigate to={already} replace />;

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    if (busy) return;
    const found: Record<string, string> = {};
    if (mode === "register" && fullName.trim().length < 2) found.fullName = "Vui lòng nhập họ tên (ít nhất 2 ký tự).";
    if (!email.trim()) found.email = "Vui lòng nhập email.";
    if (!password) found.password = "Vui lòng nhập mật khẩu.";
    if (isRegister) {
      const issues = passwordIssues(password);
      if (password && issues.length > 0) found.password = issues[0];
      if (password !== confirm) found.confirm = "Mật khẩu nhập lại không khớp.";
    }
    setErrors(found); setError(null);
    if (Object.keys(found).length > 0) return;

    setBusy(true);
    try {
      const path = mode === "login" ? "/auth/login" : isPartner ? "/auth/register" : "/auth/register-customer";
      const extra: Record<string, string> = mode === "register" ? { fullName: fullName.trim().replace(/\s+/g, " ") } : {};
      const area = await signIn(api, store, path, email.trim(), password, extra, mode === "login" && remember);
      // Đăng nhập xong quay lại trang đang xem (không có thì về trang chủ; vào khu quản trị/CTV/tài khoản qua biểu tượng tài khoản).
      // Đăng ký CTV thì vào khu của mình để điền tiếp hồ sơ.
      navigate(mode === "login" ? (from ?? "/") : area, { replace: true });
    } catch (e) {
      setError(authErrorMessage(e));
    } finally { setBusy(false); }
  }

  return (
    <div className="home-page">
      <HomeHeader />
      <main className="shop-page shop-auth">
        <form className="shop-card shop-auth-card" onSubmit={submit} noValidate>
          <Link className="shop-auth-logo-link" to="/" aria-label="Phúc Vị Foods, về trang chủ"><img className="shop-auth-logo" src="/images/phuc-vi-logo.png" alt="Phúc Vị Foods" /></Link>
          <h1 className="shop-title">{isPartner ? "Đăng ký cộng tác viên" : mode === "register" ? "Đăng ký tài khoản" : "Đăng nhập"}</h1>
          <p className="shop-muted">
            {isPartner ? "Tạo tài khoản để nhận link giới thiệu và hoa hồng 10% cho mỗi đơn." : mode === "register" ? "" : ""}
          </p>
          {mode === "register" && (
            <Field label="Họ và tên" error={errors.fullName}>
              <input value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="name" maxLength={100} autoFocus />
            </Field>
          )}
          <Field label="Email" error={errors.email}>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" autoFocus={mode !== "register"} />
          </Field>
          <Field label="Mật khẩu" error={errors.password} hint={isRegister ? "Ít nhất 8 ký tự, có chữ và số." : undefined}>
            <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={isRegister ? "new-password" : "current-password"} />
          </Field>
          {isRegister && (
            <Field label="Nhập lại mật khẩu" error={errors.confirm}>
              <PasswordInput value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
            </Field>
          )}
          {mode === "login" && (
            <label className="shop-check shop-remember">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
              <span>Ghi nhớ đăng nhập<small className="shop-muted"></small></span>
            </label>
          )}
          {passwordReset && mode === "login" && <p className="shop-note shop-success-title" role="status"><SuccessCheck size={18} /> Đã đặt lại mật khẩu. Hãy đăng nhập bằng mật khẩu mới.</p>}
          {error && <p className="shop-error" role="alert">{error}</p>}
          <button className="shop-btn primary" type="submit" disabled={busy}>{busy ? "Đang xử lý..." : isRegister ? "Tạo tài khoản" : "Đăng nhập"}</button>
          <p className="shop-auth-links">
            {mode === "login" && <><Link to="/forgot-password">Quên mật khẩu?</Link><br /></>}
            {isRegister
              ? <>Đã có tài khoản? <Link to="/login" state={keepFrom}>Đăng nhập</Link></>
              : <>Chưa có tài khoản? <Link to="/register" state={keepFrom}>Đăng ký</Link></>}
            <br />
            {isPartner
              ? <Link to="/affiliate">Tìm hiểu chương trình cộng tác viên</Link>
              : <>Muốn nhận hoa hồng? <Link to="/affiliate/register">Đăng ký làm cộng tác viên</Link></>}
          </p>
        </form>
      </main>
      <HomeFooter />
    </div>
  );
}

export const LoginPage = () => <AuthForm mode="login" />;
/** Khách mua hàng đăng ký tài khoản (/register): cùng dạng phiếu đăng ký với cộng tác viên. */
export function RegisterPage() {
  useDocumentTitle("Đăng ký tài khoản");
  const navigate = useNavigate();
  const from = safeReturnPath((useLocation().state as { from?: unknown } | null)?.from);
  // Chỉ xét lúc mở trang, như trang đăng nhập (không đá sang trang tài khoản ngay sau khi vừa tạo tài khoản ở đây).
  const [already] = useState(() => signedInTo(store));
  if (already) return <Navigate to={already} replace />;
  return (
    <div className="home-page">
      <HomeHeader />
      <main className="shop-page ad-vars ad-sheet-page">
        {/* Tạo tài khoản xong quay lại trang đang xem (vd trang sản phẩm), không có thì vào trang tài khoản. */}
        <RegisterSheet kind="customer" onDone={(to) => navigate(from ?? to, { replace: true })} />
      </main>
      <HomeFooter />
    </div>
  );
}
