import { useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import { Field, Modal } from "../admin/ui";
import { authErrorMessage, signIn } from "../lib/account";
import { api } from "../lib/api";
import { passwordIssues } from "../lib/partnerAuth";
import { authStorage } from "../lib/storage";
import { PasswordInput } from "./PasswordInput";
import "../admin/admin.css";
import "./checkout-auth.css";

const store = authStorage();

type Tab = "login" | "register";

/**
 * Khung đăng nhập / tạo tài khoản ngay trên trang thanh toán, hiện khi khách chưa đăng nhập bấm "Đặt hàng".
 * Không rời trang nên thông tin giao hàng đã điền giữ nguyên; xong thì gọi `onSignedIn` để trang đặt hàng luôn.
 * Ô tạo tài khoản điền sẵn họ tên, email khách vừa nhập ở phần giao hàng.
 */
export function CheckoutAuthDialog({ fullName, email, onSignedIn, onClose }: {
  fullName: string;
  email: string;
  onSignedIn: () => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<Tab>("login");
  const [f, setF] = useState({ fullName: fullName.trim(), email: email.trim(), password: "", confirm: "" });
  const [remember, setRemember] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: string) => { setF((x) => ({ ...x, [k]: v })); setErrors((e) => ({ ...e, [k]: "" })); };
  const switchTab = (t: Tab) => { setTab(t); setErrors({}); setMessage(null); };

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    if (busy) return;
    const found: Record<string, string> = {};
    if (tab === "register" && f.fullName.trim().length < 2) found.fullName = "Vui lòng nhập họ tên (ít nhất 2 ký tự).";
    if (!f.email.trim()) found.email = "Vui lòng nhập email.";
    if (!f.password) found.password = "Vui lòng nhập mật khẩu.";
    if (tab === "register") {
      const issues = passwordIssues(f.password);
      if (f.password && issues.length > 0) found.password = issues[0];
      if (f.password !== f.confirm) found.confirm = "Mật khẩu nhập lại không khớp.";
    }
    setErrors(found);
    setMessage(null);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    try {
      if (tab === "login") await signIn(api, store, "/auth/login", f.email.trim(), f.password, {}, remember);
      else await signIn(api, store, "/auth/register-customer", f.email.trim(), f.password, { fullName: f.fullName.trim().replace(/\s+/g, " ") });
      onSignedIn();
    } catch (e) {
      setMessage(authErrorMessage(e));
      setBusy(false);
    }
  }

  return createPortal(
    <div className="ad-vars co-auth">
      <Modal title="Đăng nhập để đặt hàng" onClose={() => { if (!busy) onClose(); }}>
        <div className="ad-tabs" role="tablist" aria-label="Đăng nhập hoặc tạo tài khoản">
          <button type="button" role="tab" aria-selected={tab === "login"} className={tab === "login" ? "active" : ""} onClick={() => switchTab("login")}>Đăng nhập</button>
          <button type="button" role="tab" aria-selected={tab === "register"} className={tab === "register" ? "active" : ""} onClick={() => switchTab("register")}>Tạo tài khoản</button>
        </div>
        <form onSubmit={submit} noValidate>
          {tab === "register" && (
            <Field label="Họ và tên" error={errors.fullName}>
              <input value={f.fullName} onChange={(e) => set("fullName", e.target.value)} autoComplete="name" maxLength={100} />
            </Field>
          )}
          <Field label="Email" error={errors.email}>
            <input type="email" value={f.email} onChange={(e) => set("email", e.target.value)} autoComplete={tab === "login" ? "username" : "email"} autoFocus />
          </Field>
          <Field label="Mật khẩu" error={errors.password} hint={tab === "register" ? "Ít nhất 8 ký tự, có chữ và số." : undefined}>
            <PasswordInput value={f.password} onChange={(e) => set("password", e.target.value)} autoComplete={tab === "login" ? "current-password" : "new-password"} />
          </Field>
          {tab === "register" && (
            <Field label="Nhập lại mật khẩu" error={errors.confirm}>
              <PasswordInput value={f.confirm} onChange={(e) => set("confirm", e.target.value)} autoComplete="new-password" />
            </Field>
          )}
          {tab === "login" && (
            <div className="co-auth-row">
              <label className="co-auth-remember">
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                <span>Ghi nhớ đăng nhập</span>
              </label>
              <Link className="ad-link" to="/forgot-password">Quên mật khẩu?</Link>
            </div>
          )}
          {message && <p className="ad-error" role="alert">{message}</p>}
          <button className="ad-btn primary co-auth-submit" type="submit" disabled={busy}>
            {busy ? "Đang xử lý..." : tab === "login" ? "Đăng nhập và đặt hàng" : "Tạo tài khoản và đặt hàng"}
          </button>
        </form>
      </Modal>
    </div>,
    document.body,
  );
}
