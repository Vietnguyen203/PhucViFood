import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import type { AdminAffiliate, AdminCommission, AdminOrder, AdminPayout } from "../lib/admin/types";
import type { PayoutRequest } from "../lib/payoutRequest";
import type { Consultation } from "../lib/consultation";
import { buildNotices, buildPartnerNotices, buildTeamNotices, countUnread, titleWithCount, type NoticeData, type NoticeSources } from "../lib/admin/notifications";
import type { TeamOrder } from "../lib/partner";
import { openNotificationStream } from "../lib/notificationStream";
import { useAdmin } from "./AdminContext";
import { AdIcon } from "./icons";
import "./notification-bell.css";

const fmtDateTime = (iso: string) => new Date(iso).toLocaleString("vi-VN", { hour12: false, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Hỏi máy chủ mỗi 15 giây khi tab đang mở (khi chưa có luồng báo ngay). */
const POLL_MS = 15_000;
/** Có luồng báo ngay (SSE) thì chỉ hỏi định kỳ thưa để phòng sót. */
const LIVE_POLL_MS = 60_000;
/** Tab ẩn quá lâu thì đóng luồng (bớt kết nối giữ mở trên hosting), quay lại tab thì mở lại. */
const HIDDEN_CLOSE_MS = 60_000;

/** Tiếng "ting" ngắn bằng WebAudio (trình duyệt chặn thì thôi). */
function ting() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(1320, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.25);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.6);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.65);
    osc.onended = () => void ctx.close();
  } catch { /* bỏ qua */ }
}

type Adm = ReturnType<typeof useAdmin>["adm"];

/** Admin: đơn chờ xác nhận, CTV chờ duyệt, yêu cầu rút tiền chờ xử lý. */
type CareQueueItem = NoticeSources["care"]["items"][number];

export async function loadAdminNotices(adm: Adm): Promise<NoticeData> {
  const [o, a, p, c, q] = await Promise.all([
    adm<AdminOrder[]>("/orders?filter[status]=PLACED&sort=-placedAt&pageSize=5"),
    adm<AdminAffiliate[]>("/affiliates?filter[status]=PENDING&sort=-createdAt&pageSize=5"),
    adm<PayoutRequest[]>("/payout-requests?filter[status]=PENDING&sort=-createdAt&pageSize=5"),
    adm<Consultation[]>("/consultation-requests?filter[status]=NEW&sort=-createdAt&pageSize=5"),
    adm<CareQueueItem[]>("/orders/cskh-queue?contacted=no&pageSize=5"),
  ]);
  return buildNotices({
    orders: { total: o.meta?.pagination?.total ?? o.data.length, items: o.data },
    affiliates: { total: a.meta?.pagination?.total ?? a.data.length, items: a.data },
    payouts: { total: p.meta?.pagination?.total ?? p.data.length, items: p.data },
    consultations: { total: c.meta?.pagination?.total ?? c.data.length, items: c.data },
    care: { total: q.meta?.pagination?.total ?? q.data.length, items: q.data },
  });
}

/** CTV: hoa hồng vừa phát sinh / đổi trạng thái, lần chi trả, yêu cầu rút tiền đã xử lý. */
export async function loadPartnerNotices(adm: Adm): Promise<NoticeData> {
  const [c, p, r] = await Promise.all([
    adm<AdminCommission[]>("/me/commissions?sort=-updatedAt&pageSize=15"),
    adm<AdminPayout[]>("/me/payouts?sort=-createdAt&pageSize=5"),
    adm<PayoutRequest[]>("/me/payout-requests?sort=-createdAt&pageSize=5"),
  ]);
  return buildPartnerNotices({ commissions: c.data, payouts: p.data, requests: r.data });
}

/** Chuông của admin (nằm trong AdminProvider). */
export function AdminBell() {
  const { adm, auth, session } = useAdmin();
  const load = useCallback(() => loadAdminNotices(adm), [adm]);
  return <NotificationBell load={load} live={auth.freshAccessToken} userId={session?.user.id ?? ""} scope="admin" heading="Việc cần xử lý" emptyText="Không có việc nào đang chờ." />;
}

/** Team kinh doanh: đơn mới qua link của team và đơn đổi trạng thái (team không có hoa hồng từng đơn). */
export async function loadTeamNotices(adm: Adm): Promise<NoticeData> {
  const o = await adm<TeamOrder[]>("/me/orders?sort=-updatedAt&pageSize=15");
  return buildTeamNotices(o.data);
}

/** Chuông của CTV hoặc team kinh doanh (nằm trong AdminProvider của khu CTV). */
export function PartnerBell({ team = false }: { team?: boolean }) {
  const { adm, auth, session } = useAdmin();
  const load = useCallback(() => (team ? loadTeamNotices(adm) : loadPartnerNotices(adm)), [adm, team]);
  return <NotificationBell load={load} live={auth.freshAccessToken} userId={session?.user.id ?? ""} scope="partner" heading="Thông báo" emptyText="Chưa có thông báo nào." />;
}

/**
 * Chuông thông báo (dùng chung admin, CTV và khách). Admin: số trên chuông là tổng việc đang chờ, có ô tóm tắt từng nhóm.
 * CTV: số trên chuông là số thông báo mới kể từ lần mở chuông trước.
 * Có `live` (hàm lấy token): nghe luồng SSE (`liveUrl`, mặc định luồng của admin/CTV) để tải lại ngay khi có thay đổi;
 * luồng đứt thì quay về hỏi mỗi 15 giây.
 */
export function NotificationBell({ load: fetchNotices, live: liveToken, liveUrl, userId, scope, heading, emptyText, className = "" }: { load: () => Promise<NoticeData>; live?: () => Promise<string | null>; liveUrl?: string; userId: string; scope: string; heading: string; emptyText: string; className?: string }) {
  const seenKey = `pv.${scope}.notif.seen.${userId}`;
  const [data, setData] = useState<NoticeData | null>(null);
  const [lastSeen, setLastSeen] = useState<string | null>(() => localStorage.getItem(seenKey));
  const [open, setOpen] = useState(false);
  const known = useRef<Set<string> | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const next = await fetchNotices();
    // Kêu "ting" khi có việc mới so với lần hỏi trước (không kêu ở lần tải đầu).
    if (known.current && next.items.some((i) => !known.current!.has(i.key))) ting();
    known.current = new Set(next.items.map((i) => i.key));
    setData(next);
  }, [fetchNotices]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    let live = false;
    // Tab đang ẩn thì không tải (như khi hỏi định kỳ); quay lại tab thì tải ngay (onVis).
    const visible = () => document.visibilityState === "visible";
    const refresh = () => { if (visible()) void load().catch(() => {}); };
    const schedule = (ms: number) => { clearTimeout(timer); if (!stopped) timer = setTimeout(tick, ms); };
    const tick = async () => {
      if (visible()) await load().catch(() => {});
      schedule(live ? LIVE_POLL_MS : POLL_MS);
    };
    void tick();
    let stopStream: (() => void) | undefined;
    let hideTimer: ReturnType<typeof setTimeout> | undefined;
    // Luồng đứt hoặc bị đóng: quay về hỏi mỗi 15 giây ngay, không chờ hết lượt hỏi thưa.
    const goPolling = () => { if (live) { live = false; schedule(POLL_MS); } };
    const startStream = () => {
      if (!liveToken || stopStream) return;
      stopStream = openNotificationStream(liveToken, {
        // Vừa thông (hoặc nối lại): tải một lần để bắt kịp thay đổi lúc đứt.
        onReady: () => { live = true; refresh(); },
        onChanged: refresh,
        onDown: goPolling,
      }, liveUrl ? { url: liveUrl } : {});
    };
    const closeStream = () => { stopStream?.(); stopStream = undefined; goPolling(); };
    if (visible()) startStream();
    const onVis = () => {
      if (visible()) { clearTimeout(hideTimer); startStream(); refresh(); }
      else { clearTimeout(hideTimer); hideTimer = setTimeout(closeStream, HIDDEN_CLOSE_MS); }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => { stopped = true; clearTimeout(timer); clearTimeout(hideTimer); stopStream?.(); document.removeEventListener("visibilitychange", onVis); };
  }, [load, liveToken, liveUrl]);

  const unread = data ? countUnread(data.items, lastSeen) : 0;
  // Admin: tổng việc đang chờ; CTV: số mới.
  const badge = data?.total ?? unread;

  // Số mới hiện ở đầu tiêu đề tab; theo dõi tiêu đề vì trang con có thể đổi nó.
  useEffect(() => {
    const apply = () => { const t = titleWithCount(document.title, unread); if (t !== document.title) document.title = t; };
    apply();
    const el = document.querySelector("title");
    const mo = el ? new MutationObserver(apply) : null;
    if (el && mo) mo.observe(el, { childList: true });
    return () => { mo?.disconnect(); document.title = titleWithCount(document.title, 0); };
  }, [unread]);

  // Bấm ra ngoài hoặc Esc thì đóng.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  // Mục mới tính theo mốc trước khi mở, để vẫn tô sáng được trong lúc đang xem.
  const [highlightFrom, setHighlightFrom] = useState<string | null>(null);
  const toggle = () => {
    if (!open) {
      const now = new Date().toISOString();
      localStorage.setItem(seenKey, now);
      setHighlightFrom(lastSeen);
      setLastSeen(now);
    }
    setOpen((v) => !v);
  };

  return (
    <div className={`ad-bell ${className}`.trim()} ref={box}>
      <button type="button" className={`ad-bell-btn${unread ? " has-new" : ""}`} onClick={toggle} aria-label={`Thông báo${unread ? `, ${unread} mới` : ""}`} aria-expanded={open} title="Thông báo">
        <AdIcon name="bell" size={20} />
        {badge > 0 && <span className={`ad-bell-count${unread ? " new" : ""}`}>{badge > 99 ? "99+" : badge}</span>}
      </button>
      {open && (
        <div className="ad-bell-panel" role="dialog" aria-label="Thông báo">
          <div className="ad-bell-head">{heading}</div>
          {data?.groups && <div className="ad-bell-groups">
            {data.groups.map((g) => (
              <Link key={g.kind} to={g.href} onClick={() => setOpen(false)} className={g.total ? "" : "zero"}>
                <b>{g.total}</b><span>{g.label}</span>
              </Link>
            ))}
          </div>}
          {!data ? <p className="ad-bell-empty">Đang tải…</p> : data.items.length === 0 ? <p className="ad-bell-empty">{emptyText}</p> : (
            <ul className="ad-bell-list">
              {data.items.map((i) => (
                <li key={i.key} className={!highlightFrom || i.at > highlightFrom ? "new" : ""}>
                  <Link to={i.href} onClick={() => setOpen(false)}>
                    <span className={`ad-bell-dot ${i.kind}`} aria-hidden="true" />
                    <span className="ad-bell-text"><b>{i.title}</b><small>{i.detail} · {fmtDateTime(i.at)}</small></span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
