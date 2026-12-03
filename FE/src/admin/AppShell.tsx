import { useRef, useState, type ReactNode } from "react";
import { Link, NavLink } from "react-router";
import { useAdmin } from "./AdminContext";
import { ChangePasswordModal } from "./ChangePasswordModal";
import { IconButton } from "./icons";
import { NotificationBell } from "./NotificationBell";
import { Toasts, useTableLabels } from "./ui";

export interface NavGroup { group: string; items: Array<[to: string, label: string]> }

/**
 * Khung chung của khu quản trị và khu cộng tác viên (cùng một thiết kế): tên khu, menu theo nhóm, link về cửa hàng,
 * tài khoản đang đăng nhập (đổi mật khẩu, đăng xuất), thanh trên cùng có nút mở menu trên điện thoại.
 */
export function AppShell({ area, nav, rootPath, children, bell = false }: { area: string; nav: NavGroup[]; rootPath: string; children: ReactNode; bell?: boolean }) {
  const { session, logout } = useAdmin();
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  useTableLabels(mainRef);
  return (
    <div className="ad-shell">
      <aside className={`ad-side${open ? " open" : ""}`}>
        <Link className="ad-brand" to="/" title="Về trang chủ cửa hàng" aria-label={`Phúc Vị ${area}, về trang chủ cửa hàng`}>Phúc Vị <small>{area}</small></Link>
        <nav onClick={() => setOpen(false)}>
          {nav.map((g) => (
            <div key={g.group}>
              <h3>{g.group}</h3>
              {g.items.map(([to, label]) => <NavLink key={to} to={to} end={to === rootPath} className={({ isActive }) => (isActive ? "active" : "")}>{label}</NavLink>)}
            </div>
          ))}
          <div className="ad-nav-back"><Link to="/">← Về cửa hàng</Link></div>
        </nav>
        {session && (
          <div className="ad-user">
            <span title={session.user.email}>{session.user.email}</span>
            <IconButton icon="key" label="Đổi mật khẩu" onClick={() => setPw(true)} />
            <IconButton icon="logout" label="Đăng xuất" onClick={() => void logout()} />
          </div>
        )}
      </aside>
      <div className="ad-main">
        <header className="ad-top"><button className="ad-btn ad-menu" onClick={() => setOpen((o) => !o)} aria-label="Mở menu">☰</button><span>Phúc Vị Foods · {area}</span></header>
        {bell && session && <div className="ad-bell-dock"><NotificationBell /></div>}
        <main className="ad-content" ref={mainRef}>{children}</main>
      </div>
      {pw && <ChangePasswordModal onClose={() => setPw(false)} />}
      <Toasts />
    </div>
  );
}
