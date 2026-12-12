import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Link, useLocation } from "react-router";
import {
  clearTrackingCookies, fetchAnalyticsIds, hasAnyId, readConsent, startTracking, trackPageView, writeConsent,
  type AnalyticsIds, type Consent,
} from "../lib/analytics";
import { safeStorage } from "../lib/storage";

const store = safeStorage();

// Trạng thái dùng chung giữa khung cookie và chân trang (nút "Cài đặt cookie").
let ids: AnalyticsIds | null = null;
let panelOpen = false;
let lastSentPath: string | null = null;
const TITLE_WAIT_MS = 1500;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** Mở lại khung cookie (chân trang). */
export function openCookieSettings(): void {
  panelOpen = true;
  emit();
}

/** Cửa hàng có gắn công cụ đo lường nào không (không có thì không cần hỏi cookie). */
export function useTrackingConfigured(): boolean {
  return useSyncExternalStore(subscribe, () => !!ids && hasAnyId(ids), () => false);
}

let loading: Promise<void> | null = null;
function loadIds(): Promise<void> {
  loading ??= fetchAnalyticsIds()
    .then((v) => { ids = v; })
    .catch(() => { ids = { ga4Id: null, metaPixelId: null }; }) // lỗi mạng: coi như chưa gắn, không làm phiền khách
    .finally(emit);
  return loading;
}

/**
 * Khung hỏi đồng ý cookie đo lường (Google Analytics, Facebook Pixel) và gửi lượt xem trang khi đã đồng ý.
 * Chỉ hiện khi backend có cấu hình mã đo lường và khách chưa chọn (hoặc bấm "Cài đặt cookie" ở chân trang).
 */
export function CookieConsent() {
  const configured = useTrackingConfigured();
  const open = useSyncExternalStore(subscribe, () => panelOpen, () => false);
  const [consent, setConsent] = useState<Consent | null>(() => readConsent(store));
  const { pathname, search } = useLocation();
  const acceptRef = useRef<HTMLButtonElement>(null);

  useEffect(() => { void loadIds(); }, []);

  // Đã đồng ý: nạp script, gửi trang đầu tiên.
  useEffect(() => {
    if (!configured || consent !== "granted" || !ids) return;
    startTracking(ids);
  }, [configured, consent]);

  // Mỗi lần chuyển trang (React Router không tải lại trang) gửi một lượt xem; không gửi lặp cùng một trang.
  useEffect(() => {
    if (!configured || consent !== "granted") return;
    const path = `${pathname}${search}`;
    if (path === lastSentPath) return;
    // Trang có dữ liệu (sản phẩm, bài viết) chỉ đặt tiêu đề sau khi tải xong: chờ tiêu đề đổi, tối đa TITLE_WAIT_MS.
    const before = document.title;
    const startedAt = Date.now();
    const t = window.setInterval(() => {
      if (document.title === before && Date.now() - startedAt < TITLE_WAIT_MS) return;
      window.clearInterval(t);
      lastSentPath = path;
      trackPageView(path);
    }, 100);
    return () => window.clearInterval(t);
  }, [configured, consent, pathname, search]);

  const visible = configured && (consent === null || open);
  useEffect(() => { if (open && visible) acceptRef.current?.focus(); }, [open, visible]);

  function choose(value: Consent) {
    const wasGranted = consent === "granted";
    writeConsent(store, value);
    setConsent(value);
    panelOpen = false;
    emit();
    // Rút lại đồng ý: xóa cookie đã tạo và tải lại để gỡ script đang chạy.
    if (value === "denied" && wasGranted) { clearTrackingCookies(); window.location.reload(); }
  }

  if (!visible) return null;
  return (
    <section className="cookie-consent" role="region" aria-label="Đồng ý cookie" onKeyDown={(e) => { if (e.key === "Escape" && consent !== null) { panelOpen = false; emit(); } }}>
      <p className="cookie-consent-text">
        Phúc Vị dùng cookie của Google Analytics và Facebook để đo lượt truy cập và hiệu quả quảng cáo. Bạn có thể đổi lựa chọn bất cứ lúc nào ở cuối trang.{" "}
        <Link to="/info/privacy">Chính sách bảo mật</Link>
      </p>
      <div className="cookie-consent-actions">
        <button type="button" className="shop-btn" onClick={() => choose("denied")}>Từ chối</button>
        <button type="button" ref={acceptRef} className="shop-btn primary" onClick={() => choose("granted")}>Đồng ý</button>
      </div>
    </section>
  );
}
