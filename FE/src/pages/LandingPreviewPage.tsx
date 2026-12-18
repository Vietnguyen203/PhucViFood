import { useEffect, useRef, useState } from "react";
import { LandingBlocks } from "../components/LandingBlocks";
import { HomeFooter } from "../components/SiteFooter";
import { HomeHeader } from "../components/SiteHeader";
import { isPreviewFocus, isPreviewMessage, PREVIEW_MESSAGE, resolveBlocks, toBackground, type LandingBackground, type LandingTheme, type ResolvedBlock } from "../lib/landing";
import { useProductSource } from "../components/useProductSource";
import "../home.css";

/**
 * Khung xem trước landing page, chỉ dùng trong iframe của trang admin (/landing-preview, không lên Google).
 * Nhận nội dung đang sửa qua postMessage (chỉ từ trang cha cùng nguồn) và hiển thị y như trang khách.
 */
export default function LandingPreviewPage() {
  const source = useProductSource();
  const [page, setPage] = useState<{ title: string; theme: LandingTheme; blocks: ResolvedBlock[]; background: LandingBackground | null } | null>(null);
  const seq = useRef(0);
  // Khối admin đang sửa: cuộn tới khi đổi khối (mượt) và giữ ở đó khi nội dung cập nhật lại (không mượt, đỡ giật).
  const [focus, setFocus] = useState<number | null>(null);
  const lastFocus = useRef<number | null>(null);
  useEffect(() => {
    if (focus === null || !page) return;
    const changed = lastFocus.current !== focus;
    lastFocus.current = focus;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.querySelector(`[data-block="${focus}"]`)?.scrollIntoView({ behavior: changed && !reduce ? "smooth" : "auto", block: "start" });
  }, [focus, page]);
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== window.parent) return;
      if (isPreviewFocus(e.data)) { setFocus(e.data.index); return; }
      if (!isPreviewMessage(e.data)) return;
      const n = ++seq.current;
      const { title, theme, blocks } = e.data;
      const background = toBackground(e.data.background?.imageUrl, e.data.background?.opacity);
      void resolveBlocks(blocks, source).then((resolved) => { if (n === seq.current) setPage({ title, theme, blocks: resolved, background }); });
    };
    window.addEventListener("message", onMessage);
    // Báo trang cha đã sẵn sàng nhận nội dung.
    if (window.parent !== window) window.parent.postMessage({ type: `${PREVIEW_MESSAGE}-ready` }, window.location.origin);
    return () => window.removeEventListener("message", onMessage);
  }, [source]);
  return (
    <div className="home-page">
      <HomeHeader />
      <main>
        {page ? <LandingBlocks title={page.title || "Tên trang"} theme={page.theme} blocks={page.blocks} background={page.background} />
          : <div className="lp-page"><p className="lp-empty" role="status">Đang chờ nội dung xem trước...</p></div>}
      </main>
      <HomeFooter />
    </div>
  );
}
