import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import type { AdminOrder, AdminAffiliate } from "../lib/admin/types";
import type { PayoutRequest } from "../lib/payoutRequest";
import { buildNotices, countUnread, titleWithCount, type AdminNotice, type NoticeGroup } from "../lib/admin/notifications";
import { useAdmin } from "./AdminContext";
import { AdIcon } from "./icons";
import { fmtDateTime } from "./ui";

/** Hỏi máy chủ mỗi 15 giây khi tab đang mở. */
const POLL_MS = 15_000;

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

/** Chuông thông báo của admin: đơn chờ xác nhận, CTV chờ duyệt, yêu cầu rút tiền. */
export function NotificationBell() {
  const { adm, session } = useAdmin();
  const seenKey = `pv.admin.notif.seen.${session?.user.id ?? ""}`;
  const [data, setData] = useState<{ items: AdminNotice[]; groups: NoticeGroup[]; total: number } | null>(null);
  const [lastSeen, setLastSeen] = useState<string | null>(() => localStorage.getItem(seenKey));
  const [open, setOpen] = useState(false);
  const known = useRef<Set<string> | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const page = "sort=-{f}&pageSize=5";
    const [o, a, p] = await Promise.all([
      adm<AdminOrder[]>(`/orders?filter[status]=PLACED&${page.replace("{f}", "placedAt")}`),
      adm<AdminAffiliate[]>(`/affiliates?filter[status]=PENDING&${page.replace("{f}", "createdAt")}`),
      adm<PayoutRequest[]>(`/payout-requests?filter[status]=PENDING&${page.replace("{f}", "createdAt")}`),
    ]);
    const next = buildNotices({
      orders: { total: o.meta?.pagination?.total ?? o.data.length, items: o.data },
      affiliates: { total: a.meta?.pagination?.total ?? a.data.length, items: a.data },
      payouts: { total: p.meta?.pagination?.total ?? p.data.length, items: p.data },
    });
    // Kêu "ting" khi có việc mới so với lần hỏi trước (không kêu ở lần tải đầu).
    if (known.current && next.items.some((i) => !known.current!.has(i.key))) ting();
    known.current = new Set(next.items.map((i) => i.key));
    setData(next);
  }, [adm]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const tick = async () => {
      if (document.visibilityState === "visible") await load().catch(() => {});
      if (!stopped) timer = setTimeout(tick, POLL_MS);
    };
    void tick();
    const onVis = () => { if (document.visibilityState === "visible") void load().catch(() => {}); };
    document.addEventListener("visibilitychange", onVis);
    return () => { stopped = true; clearTimeout(timer); document.removeEventListener("visibilitychange", onVis); };
  }, [load]);

  const unread = data ? countUnread(data.items, lastSeen) : 0;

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
    <div className="ad-bell" ref={box}>
      <button type="button" className={`ad-bell-btn${unread ? " has-new" : ""}`} onClick={toggle} aria-label={`Thông báo${unread ? `, ${unread} mới` : ""}`} aria-expanded={open} title="Thông báo">
        <AdIcon name="bell" size={20} />
        {(data?.total ?? 0) > 0 && <span className={`ad-bell-count${unread ? " new" : ""}`}>{data!.total > 99 ? "99+" : data!.total}</span>}
      </button>
      {open && (
        <div className="ad-bell-panel" role="dialog" aria-label="Thông báo">
          <div className="ad-bell-head">Việc cần xử lý</div>
          <div className="ad-bell-groups">
            {data?.groups.map((g) => (
              <Link key={g.kind} to={g.href} onClick={() => setOpen(false)} className={g.total ? "" : "zero"}>
                <b>{g.total}</b><span>{g.label}</span>
              </Link>
            ))}
          </div>
          {!data ? <p className="ad-bell-empty">Đang tải…</p> : data.items.length === 0 ? <p className="ad-bell-empty">Không có việc nào đang chờ.</p> : (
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
