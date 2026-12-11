import { useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router";
import { Field } from "../admin/ui";
import { authErrorMessage, safeReturnPath, signIn } from "../lib/account";
import { api } from "../lib/api";
import { passwordIssues } from "../lib/partnerAuth";
import { authStorage } from "../lib/storage";
import "../admin/admin.css";
import { PasswordInput } from "./PasswordInput";

const store = authStorage();

/**
 * Đăng ký tài khoản (cùng kiểu với phiếu hồ sơ CTV): khách mua hàng có thêm họ tên; người đăng ký CTV tạo tài khoản khách
 * trước rồi mới điền phiếu hồ sơ. Đăng ký xong thì lưu phiên khách và gọi onDone với trang đích.
 */
export function RegisterSheet({ kind, onDone }: { kind: "customer" | "partner"; onDone: (to: string) => void }) {
  const partner = kind === "partner";
  const [f, setF] = useState({ fullName: "", email: "", password: "", confirm: "" });
  const set = (k: keyof typeof f, v: string) => { setF((x) => ({ ...x, [k]: v })); setErrors((e) => ({ ...e, [k]: "" })); };
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Chuyển sang trang đăng nhập vẫn mang theo trang khách đang xem (để đăng nhập xong quay lại đó).
  const from = safeReturnPath((useLocation().state as { from?: unknown } | null)?.from);

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    if (busy) return;
    const found: Record<string, string> = {};
    if (!partner && f.fullName.trim().length < 2) found.fullName = "Vui lòng nhập họ tên (ít nhất 2 ký tự).";
    if (!f.email.trim()) found.email = "Vui lòng nhập email.";
    const issues = passwordIssues(f.password);
    if (!f.password) found.password = "Vui lòng nhập mật khẩu."; else if (issues.length) found.password = issues[0];
    if (f.password !== f.confirm) found.confirm = "Mật khẩu nhập lại không khớp.";
    setErrors(found);
    setMessage(null);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      const to = await signIn(api, store, partner ? "/auth/register" : "/auth/register-customer", f.email.trim(), f.password, partner ? {} : { fullName: f.fullName.trim().replace(/\s+/g, " ") });
      onDone(to);
    } catch (e) {
      setMessage(authErrorMessage(e));
    } finally { setBusy(false); }
  }

  return (
    <form className="ad-card ad-sheet" onSubmit={submit} noValidate>
      <header className="ad-sheet-head">
        <span>Phúc Vị Foods{partner ? " · Chương trình cộng tác viên" : ""}</span>
        <h2>{partner ? "Phiếu đăng ký cộng tác viên" : "Đăng ký tài khoản"}</h2>
        <p>{partner
          ? "Bước 1/2: tạo tài khoản. Bước 2: điền thông tin cá nhân và ảnh CCCD. Trong lúc chờ duyệt, bạn mua hàng như khách; được duyệt thì tài khoản chuyển thành cộng tác viên và bạn nhận thư báo."
          : ""}</p>
      </header>
      <section className="ad-sheet-sec">
        <h3><b>1</b>Tài khoản đăng nhập</h3>
        <div className="ad-grid2">
          {!partner && (
            <div className="ad-span2">
              <Field label="Họ và tên *" error={errors.fullName}><input value={f.fullName} onChange={(e) => set("fullName", e.target.value)} autoComplete="name" maxLength={100} autoFocus /></Field>
            </div>
          )}
          <div className="ad-span2">
            <Field label="Email *" error={errors.email} hint="Dùng để đăng nhập và nhận thư từ Phúc Vị."><input type="email" value={f.email} onChange={(e) => set("email", e.target.value)} autoComplete="username" autoFocus={partner} /></Field>
          </div>
          <Field label="Mật khẩu *" error={errors.password} hint="Ít nhất 8 ký tự, có chữ và số."><PasswordInput value={f.password} onChange={(e) => set("password", e.target.value)} autoComplete="new-password" /></Field>
          <Field label="Nhập lại mật khẩu *" error={errors.confirm}><PasswordInput value={f.confirm} onChange={(e) => set("confirm", e.target.value)} autoComplete="new-password" /></Field>
        </div>
      </section>
      <footer className="ad-sheet-foot">
        {message && <p className="ad-error" role="alert">{message}</p>}
        <p className="ad-muted" style={{ margin: 0 }}>Đã có tài khoản? <Link className="ad-link" to="/login" state={from ? { from } : undefined}>Đăng nhập</Link>{partner ? <> · <Link className="ad-link" to="/affiliate">Tìm hiểu chương trình cộng tác viên</Link></> : <> · <Link className="ad-link" to="/affiliate/register">Đăng ký làm cộng tác viên</Link></>}</p>
        <button className="ad-btn primary" type="submit" disabled={busy}>{busy ? "Đang tạo..." : partner ? "Tạo tài khoản, sang bước 2" : "Tạo tài khoản"}</button>
      </footer>
    </form>
  );
}
