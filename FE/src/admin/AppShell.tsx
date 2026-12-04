import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router";
import { activeGroupName, ensureOpen, parseOpenGroups, toggleGroup } from "../lib/navGroups";
import { useAdmin } from "./AdminContext";
import { ChangePasswordModal } from "./ChangePasswordModal";
import { IconButton } from "./icons";
import { Toasts, useTableLabels } from "./ui";

export interface NavGroup { group: string; items: Array<[to: string, label: string]> }

/** localStorage có thể bị chặn (chế độ riêng tư): khi đó chỉ không ghi nhớ, menu vẫn chạy. */
function readStorage(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function writeStorage(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* bỏ qua */ }
}

/**
 * Khung chung của khu quản trị và khu cộng tác viên (cùng một thiết kế): tên khu, menu theo nhóm, link về cửa hàng,
 * tài khoản đang đăng nhập (đổi mật khẩu, đăng xuất), thanh trên cùng có nút mở menu trên điện thoại.
 */
export function AppShell({ area, nav, rootPath, children, bell, collapsible = false }: {
  area: string; nav: NavGroup[]; rootPath: string; children: ReactNode; bell?: ReactNode;
  /** Mỗi nhóm menu thành mục thả xuống (bấm tiêu đề để mở/đóng); nhóm chứa trang đang mở tự mở, trạng thái được ghi nhớ. */
  collapsible?: boolean;
}) {
  const { session, logout } = useAdmin();
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  useTableLabels(mainRef);
  const baseId = useId();
  const { pathname } = useLocation();
  const activeGroup = activeGroupName(nav, pathname, rootPath);
  const storageKey = `pv.nav.open.${rootPath}`;
  const [openGroups, setOpenGroups] = useState<string[]>(() => ensureOpen(parseOpenGroups(readStorage(storageKey)) ?? [], activeGroup));
  // Sang trang thuộc nhóm đang đóng thì mở nhóm đó.
  useEffect(() => { setOpenGroups((o) => ensureOpen(o, activeGroup)); }, [activeGroup]);
  useEffect(() => { if (collapsible) writeStorage(storageKey, JSON.stringify(openGroups)); }, [collapsible, storageKey, openGroups]);
  const toggle = (group: string) => setOpenGroups((o) => toggleGroup(o, group));
  return (
    <div className="ad-shell">
      <aside className={`ad-side${open ? " open" : ""}`}>
        <Link className="ad-brand" to="/" title="Về trang chủ cửa hàng" aria-label={`Phúc Vị ${area}, về trang chủ cửa hàng`}>Phúc Vị <small>{area}</small></Link>
        <nav onClick={() => setOpen(false)}>
          {nav.map((g, i) => {
            const links = g.items.map(([to, label]) => <NavLink key={to} to={to} end={to === rootPath} className={({ isActive }) => (isActive ? "active" : "")}>{label}</NavLink>);
            if (!collapsible) return <div key={g.group}><h3>{g.group}</h3>{links}</div>;
            const expanded = openGroups.includes(g.group);
            const panelId = `${baseId}-g${i}`;
            return (
              <div key={g.group} className="ad-nav-group">
                <h3>
                  <button type="button" className={g.group === activeGroup ? "has-active" : undefined} aria-expanded={expanded} aria-controls={panelId}
                    onClick={(e) => { e.stopPropagation(); toggle(g.group); }}>
                    <span>{g.group}</span><span className="ad-nav-chevron" aria-hidden="true" />
                  </button>
                </h3>
                <div id={panelId} className="ad-nav-items" hidden={!expanded}>{links}</div>
              </div>
            );
          })}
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
        {bell && session && <div className="ad-bell-dock">{bell}</div>}
        <main className="ad-content" ref={mainRef}>{children}</main>
      </div>
      {pw && <ChangePasswordModal onClose={() => setPw(false)} />}
      <Toasts />
    </div>
  );
}
