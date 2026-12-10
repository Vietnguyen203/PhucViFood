import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, type ApiRequest, type ApiResult } from "../lib/api";
import { createAdminAuth, SESSION_KEY, type AdminAuth, type Session } from "../lib/admin/auth";
import { authStorage } from "../lib/storage";

export interface Toast { id: number; kind: "ok" | "error"; text: string }

interface AdminContextValue {
  session: Session | null;
  /** Tài khoản CSKH (SUPPORT): chỉ xem đơn hàng, khách hàng; ẩn mọi nút thao tác. */
  readOnly: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  /** Đổi mật khẩu của chính mình; phiên hiện tại nhận token mới. */
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  /** Gọi API quản trị kèm token (tự làm mới khi hết hạn). */
  adm: <T>(path: string, req?: ApiRequest) => Promise<ApiResult<T>>;
  auth: AdminAuth;
  toasts: Toast[];
  notify: (text: string, kind?: Toast["kind"]) => void;
}

const Ctx = createContext<AdminContextValue | null>(null);

/** Dùng chung cho khu quản trị và khu CTV: khác nhau ở vai trò được vào và khóa lưu phiên. */
export function AdminProvider({ children, role, sessionKey }: { children: ReactNode; role?: string | string[]; sessionKey?: string }) {
  const lost = useRef<() => void>(() => {});
  // Khởi tạo một lần: phiên dùng chung mọi tab (lib/storage.ts); mất phiên (refresh bị từ chối) thì về trạng thái chưa đăng nhập.
  const [auth] = useState(() => createAdminAuth({ api, store: authStorage(), onSessionLost: () => lost.current(), role, sessionKey }));
  const [session, setSession] = useState<Session | null>(() => auth.session());
  lost.current = () => setSession(null);
  // Tab khác đăng nhập, đăng xuất hay làm mới token: cập nhật theo (sự kiện storage chỉ báo thay đổi từ tab khác).
  useEffect(() => {
    const key = sessionKey ?? SESSION_KEY;
    // Chỉ đổi state khi đổi người hoặc vai trò (token mới thì auth tự đọc từ bộ nhớ), tránh các trang tải lại vô cớ.
    const onStorage = (e: StorageEvent) => {
      if (e.key !== key && e.key !== null) return;
      const next = auth.session();
      setSession((prev) => (next && prev && prev.user.id === next.user.id && prev.user.role === next.user.role ? prev : next));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [auth, sessionKey]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);

  const login = useCallback(async (email: string, password: string) => { setSession(await auth.login(email, password)); }, [auth]);
  const register = useCallback(async (email: string, password: string) => { setSession(await auth.register(email, password)); }, [auth]);
  const logout = useCallback(async () => { setSession(null); await auth.logout(); }, [auth]);
  const changePassword = useCallback(async (cur: string, next: string) => { setSession(await auth.changePassword(cur, next)); }, [auth]);
  const notify = useCallback((text: string, kind: Toast["kind"] = "ok") => {
    const id = ++seq.current;
    setToasts((t) => [...t, { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "error" ? 6000 : 3500);
  }, []);

  const readOnly = session?.user.role === "SUPPORT";
  const value = useMemo<AdminContextValue>(() => ({ session, readOnly, login, register, logout, changePassword, adm: auth.authed, auth, toasts, notify }), [session, readOnly, login, register, logout, changePassword, auth, toasts, notify]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAdmin(): AdminContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAdmin phải nằm trong AdminProvider");
  return v;
}
